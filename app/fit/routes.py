"""MY FIT — נתיבי API. כל נתיב מחייב התחברות (חוץ מקליטת קיצור הדרך עם טוקן אישי ו-callback של WHOOP), וכל נתון מסונן לפי המשתמש."""
from __future__ import annotations

import csv
import io
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response
from pydantic import BaseModel, Field

from ..db import Database
from ..saas.auth import Ctx, current
from . import coach, health, nutrition, service as S, store

STATIC = Path(__file__).resolve().parent.parent / "static" / "fit"
MAX_UPLOAD = 300 * 1024 * 1024


class ProfileIn(BaseModel):
    name: str | None = Field(None, max_length=60)
    age: int | None = Field(None, ge=10, le=100)
    sex: str | None = Field(None, pattern="^(male|female)$")
    height_cm: float | None = Field(None, ge=100, le=250)
    goals: list[str] | None = None
    targets: dict[str, float] | None = None
    workouts_per_week: int | None = Field(None, ge=0, le=14)
    measure_every_days: int | None = Field(None, ge=7, le=180)
    source_priority: dict[str, list[str]] | None = None


class ActivityIn(BaseModel):
    kind: str = Field(max_length=20)
    value: float | None = None
    day: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


class TextIn(BaseModel):
    text: str = Field(..., min_length=1, max_length=1000)


class ItemIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    grams: float = Field(..., gt=0, le=5000)
    per100: dict[str, float]
    state: str | None = None
    source: str | None = Field(None, max_length=80)
    source_ref: str | None = Field(None, max_length=80)
    brand: str | None = Field(None, max_length=120)


class MealIn(BaseModel):
    items: list[ItemIn] = Field(..., min_length=1, max_length=30)
    day: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    time: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")
    slot: str | None = Field(None, pattern="^(breakfast|lunch|dinner|snack)$")
    note: str | None = Field(None, max_length=500)


class ItemEdit(BaseModel):
    grams: float | None = Field(None, gt=0, le=5000)
    name: str | None = Field(None, max_length=200)


class FoodIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    brand: str | None = Field(None, max_length=120)
    state: str | None = None
    per100: dict[str, float]


class SetIn(BaseModel):
    exercise: str = Field(..., max_length=80)
    weight: float | None = Field(None, ge=0, le=1000)
    reps: int | None = Field(None, ge=0, le=500)
    rest_sec: int | None = Field(None, ge=0, le=3600)


class WorkoutIn(BaseModel):
    title: str | None = Field(None, max_length=80)
    day: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    start: str | None = Field(None, max_length=32)
    end: str | None = Field(None, max_length=32)
    groups: list[str] | None = None
    notes: str | None = Field(None, max_length=1000)
    sets: list[SetIn] | None = None


class MeasureIn(BaseModel):
    day: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    weight: float | None = Field(None, ge=30, le=300)
    belly: float | None = Field(None, ge=30, le=250)
    waist: float | None = Field(None, ge=30, le=250)
    chest: float | None = Field(None, ge=30, le=250)
    arm_r: float | None = Field(None, ge=10, le=100)
    arm_l: float | None = Field(None, ge=10, le=100)
    leg_r: float | None = Field(None, ge=20, le=150)
    leg_l: float | None = Field(None, ge=20, le=150)
    note: str | None = Field(None, max_length=500)
    photo: str | None = None


class AskIn(BaseModel):
    q: str = Field(..., min_length=1, max_length=1000)


def _valid_per100(p: dict[str, float]) -> dict:
    out = {k: float(p.get(k) or 0) for k in ("kcal", "protein", "carbs", "fat")}
    if out["kcal"] < 0 or out["kcal"] > 950 or any(v < 0 or v > 100 for k, v in out.items() if k != "kcal"):
        raise HTTPException(422, "ערכים ל-100 גרם לא סבירים — בדקו את התווית")
    return out


def register(app: FastAPI, db: Database) -> None:
    store.ensure(db)

    def U(ctx: Ctx) -> str:
        store.profile(db, ctx.user_id)
        return ctx.user_id

    # ---------------------------------------------------------------- האפליקציה עצמה (PWA בכתובת /fit)
    @app.get("/fit")
    @app.get("/fit/")
    def fit_page():
        return FileResponse(STATIC / "index.html", headers={"Cache-Control": "no-cache"})

    @app.get("/fit/manifest.webmanifest")
    def fit_manifest():
        return FileResponse(STATIC / "manifest.webmanifest", media_type="application/manifest+json")

    @app.get("/fit/sw.js")
    def fit_sw():
        return FileResponse(STATIC / "sw.js", media_type="text/javascript", headers={"Cache-Control": "no-cache", "Service-Worker-Allowed": "/fit/"})

    # ---------------------------------------------------------------- פרופיל, יום, סיכומים
    @app.get("/api/fit/me")
    def me(ctx: Ctx = Depends(current)):
        uid = U(ctx)
        return {"user": {"name": ctx.user.get("name"), "email": ctx.user.get("email")}, "profile": store.profile(db, uid),
                "sources": health.sources_status(db, uid), "ai": _ai_status()}

    @app.put("/api/fit/profile")
    def put_profile(body: ProfileIn, ctx: Ctx = Depends(current)):
        uid = U(ctx)
        data = body.model_dump(exclude_none=True)
        if "targets" in data:
            t = {k: float(v) for k, v in data["targets"].items() if k in ("kcal_min", "kcal_max", "protein", "carbs", "fat")}
            if t.get("kcal_min") and t.get("kcal_max") and t["kcal_min"] > t["kcal_max"]:
                raise HTTPException(422, "יעד הקלוריות המינימלי גבוה מהמקסימלי")
            data["targets"] = t
        return store.save_profile(db, uid, data)

    @app.get("/api/fit/day")
    def day(day: str | None = None, ctx: Ctx = Depends(current)):
        return S.day_summary(db, U(ctx), day)

    @app.get("/api/fit/week")
    def week(ctx: Ctx = Depends(current)):
        return S.week_summary(db, U(ctx))

    @app.get("/api/fit/period")
    def period(ctx: Ctx = Depends(current)):
        return S.period_summary(db, U(ctx))

    @app.post("/api/fit/activity")
    def add_activity(body: ActivityIn, ctx: Ctx = Depends(current)):
        try:
            return S.add_activity(db, U(ctx), body.kind, body.value, body.day)
        except ValueError as e:
            raise HTTPException(422, str(e)) from e

    @app.get("/api/fit/series")
    def series(kind: str, days: int = 30, ctx: Ctx = Depends(current)):
        return {"kind": kind, "points": S.series(db, U(ctx), kind, days)}

    @app.get("/api/fit/history")
    def history(day: str, ctx: Ctx = Depends(current)):
        return S.history(db, U(ctx), day)

    @app.get("/api/fit/days")
    def logged_days(ctx: Ctx = Depends(current)):
        uid = U(ctx)
        r = store.rows(db, """SELECT day FROM fit_meals WHERE user_id=? UNION SELECT day FROM fit_workouts WHERE user_id=?
                              UNION SELECT day FROM fit_measures WHERE user_id=? ORDER BY day DESC LIMIT 400""", (uid, uid, uid))
        return {"days": [x["day"] for x in r]}

    # ---------------------------------------------------------------- תזונה
    @app.post("/api/fit/parse")
    def parse(body: TextIn, ctx: Ctx = Depends(current)):
        uid = U(ctx)
        items = nutrition.parse(body.text)
        for it in items:
            res = nutrition.lookup(db, uid, it)
            it["options"], it["error"] = res["options"], res["error"]
        return {"items": items}

    @app.get("/api/fit/foods/search")
    def food_search(q: str, ctx: Ctx = Depends(current)):
        uid = U(ctx)
        saved = nutrition.saved_matches(db, uid, q, None)
        res = nutrition.search_text(q)
        return {"options": saved + res["options"], "error": None if res["ok"] else res["error"]}

    @app.get("/api/fit/foods/barcode/{code}")
    def food_barcode(code: str, ctx: Ctx = Depends(current)):
        U(ctx)
        return nutrition.barcode(code)

    @app.get("/api/fit/foods")
    def foods(ctx: Ctx = Depends(current)):
        uid = U(ctx)
        out = store.rows(db, "SELECT id, name, brand, state, per100_json, source, source_ref, uses, favorite FROM fit_foods WHERE user_id=? ORDER BY favorite DESC, uses DESC, name", (uid,))
        for f in out:
            f["per100"] = store.uj(f.pop("per100_json"))
        return {"foods": out}

    @app.post("/api/fit/foods", status_code=201)
    def add_food(body: FoodIn, ctx: Ctx = Depends(current)):
        uid = U(ctx)
        nutrition.remember(db, uid, body.name, body.state, _valid_per100(body.per100), "ידני (תווית)", None, body.brand)
        return {"ok": True}

    @app.post("/api/fit/foods/{fid}/favorite")
    def fav(fid: int, ctx: Ctx = Depends(current)):
        uid = U(ctx)
        n = store.exe(db, "UPDATE fit_foods SET favorite=1-favorite WHERE id=? AND user_id=?", (fid, uid))
        if not n:
            raise HTTPException(404, "המזון לא נמצא")
        return {"ok": True}

    @app.delete("/api/fit/foods/{fid}")
    def del_food(fid: int, ctx: Ctx = Depends(current)):
        uid = U(ctx)
        store.exe(db, "DELETE FROM fit_foods WHERE id=? AND user_id=?", (fid, uid))
        return {"ok": True}

    @app.post("/api/fit/meals", status_code=201)
    def add_meal(body: MealIn, ctx: Ctx = Depends(current)):
        uid = U(ctx)
        items = [{**i.model_dump(), "per100": _valid_per100(i.per100)} for i in body.items]
        try:
            return S.add_meal(db, uid, items, body.day, body.time, body.slot, body.note)
        except ValueError as e:
            raise HTTPException(422, str(e))

    @app.patch("/api/fit/items/{item_id}")
    def edit_item(item_id: int, body: ItemEdit, ctx: Ctx = Depends(current)):
        try:
            S.update_item(db, U(ctx), item_id, body.grams, body.name)
        except KeyError as e:
            raise HTTPException(404, str(e).strip("'"))
        return {"ok": True}

    @app.delete("/api/fit/items/{item_id}")
    def del_item(item_id: int, ctx: Ctx = Depends(current)):
        try:
            S.delete_item(db, U(ctx), item_id)
        except KeyError as e:
            raise HTTPException(404, str(e).strip("'"))
        return {"ok": True}

    @app.delete("/api/fit/meals/{mid}")
    def del_meal(mid: int, ctx: Ctx = Depends(current)):
        if not S.delete_meal(db, U(ctx), mid):
            raise HTTPException(404, "הארוחה לא נמצאה")
        return {"ok": True}

    # ---------------------------------------------------------------- אימונים
    @app.get("/api/fit/workouts")
    def workouts(exclude: int | None = None, ctx: Ctx = Depends(current)):
        uid = U(ctx)
        ex = sorted({r["exercise"] for r in store.rows(db, "SELECT DISTINCT s.exercise FROM fit_sets s JOIN fit_workouts w ON w.id=s.workout_id WHERE w.user_id=?", (uid,))})
        return {"workouts": S.workouts_of(db, uid, None, 60), "exercises": ex, "last": S.last_performance(db, uid, exclude)}

    @app.post("/api/fit/workouts", status_code=201)
    def add_workout(body: WorkoutIn, ctx: Ctx = Depends(current)):
        uid = U(ctx)
        try:
            w = S.add_workout(db, uid, body.model_dump())
        except ValueError as e:
            raise HTTPException(422, str(e))
        w["compare"] = [c for c in (S.compare_last(db, uid, e) for e in {s["exercise"] for s in w["sets"]}) if c]
        return w

    @app.put("/api/fit/workouts/{wid}")
    def put_workout(wid: int, body: WorkoutIn, ctx: Ctx = Depends(current)):
        try:
            return S.update_workout(db, U(ctx), wid, body.model_dump(exclude_unset=True))
        except KeyError as e:
            raise HTTPException(404, str(e).strip("'"))

    @app.delete("/api/fit/workouts/{wid}")
    def del_workout(wid: int, ctx: Ctx = Depends(current)):
        if not S.delete_workout(db, U(ctx), wid):
            raise HTTPException(404, "האימון לא נמצא")
        return {"ok": True}

    @app.get("/api/fit/progress")
    def progress(ctx: Ctx = Depends(current)):
        return {"exercises": S.exercise_progress(db, U(ctx))}

    # ---------------------------------------------------------------- מדידות
    @app.get("/api/fit/measures")
    def get_measures(ctx: Ctx = Depends(current)):
        uid = U(ctx)
        p = store.profile(db, uid)
        ms = S.measures(db, uid)
        nxt = None
        if ms:
            from datetime import date, timedelta
            nxt = (date.fromisoformat(ms[-1]["day"]) + timedelta(days=p.get("measure_every_days", 42))).isoformat()
        return {"measures": ms, "next_due": nxt}

    @app.post("/api/fit/measures", status_code=201)
    def add_measure(body: MeasureIn, ctx: Ctx = Depends(current)):
        try:
            return S.add_measure(db, U(ctx), body.day, body.model_dump(exclude={"day"}))
        except ValueError as e:
            raise HTTPException(422, str(e))

    @app.put("/api/fit/measures/{mid}")
    def put_measure(mid: int, body: MeasureIn, ctx: Ctx = Depends(current)):
        try:
            S.update_measure(db, U(ctx), mid, body.model_dump(exclude_none=True))
        except KeyError as e:
            raise HTTPException(404, str(e).strip("'"))
        return {"ok": True}

    @app.delete("/api/fit/measures/{mid}")
    def del_measure(mid: int, ctx: Ctx = Depends(current)):
        if not S.delete_measure(db, U(ctx), mid):
            raise HTTPException(404, "המדידה לא נמצאה")
        return {"ok": True}

    @app.get("/api/fit/measures/{mid}/photo")
    def measure_photo(mid: int, ctx: Ctx = Depends(current)):
        uid = U(ctx)
        m = next((x for x in S.measures(db, uid, with_photos=True) if x["id"] == mid), None)
        if not m or not isinstance(m.get("photo"), str):
            raise HTTPException(404, "אין תמונה")
        return {"photo": m["photo"]}

    # ---------------------------------------------------------------- AI Coach
    @app.post("/api/fit/coach")
    async def ask(body: AskIn, ctx: Ctx = Depends(current)):
        return await coach.ask(db, U(ctx), body.q)

    @app.get("/api/fit/coach")
    def coach_history(ctx: Ctx = Depends(current)):
        return {"messages": coach.history(db, U(ctx)), "ai": _ai_status()}

    # ---------------------------------------------------------------- חיבורים
    @app.get("/api/fit/sources")
    def sources(request: Request, ctx: Ctx = Depends(current)):
        uid = U(ctx)
        return {**health.sources_status(db, uid), "ingest_url": f"{_base(request)}/api/fit/ingest/{store.ingest_token(db, uid)}"}

    @app.post("/api/fit/apple/token/rotate")
    def rotate(ctx: Ctx = Depends(current)):
        store.ingest_token(db, U(ctx), rotate=True)
        return {"ok": True}

    @app.post("/api/fit/apple/import")
    async def apple_import(request: Request, ctx: Ctx = Depends(current)):
        uid = U(ctx)
        raw = await request.body()
        if not raw:
            raise HTTPException(422, "לא התקבל קובץ")
        if len(raw) > MAX_UPLOAD:
            raise HTTPException(413, "הקובץ גדול מ-300MB")
        try:
            return health.import_apple_export(db, uid, raw)
        except (ValueError, Exception) as e:  # noqa: BLE001
            raise HTTPException(422, str(e) if isinstance(e, ValueError) else "הקובץ לא נקרא — ודאו שזה export.zip מאפליקציית Health")

    @app.post("/api/fit/ingest/{token}")
    async def ingest(token: str, request: Request):
        uid = store.user_for_token(db, token)
        if not uid:
            raise HTTPException(404, "כתובת לא מוכרת")
        try:
            data = await request.json()
        except Exception:  # noqa: BLE001
            raise HTTPException(422, "צריך JSON")
        if not isinstance(data, dict):
            raise HTTPException(422, "צריך אובייקט JSON")
        try:
            return health.ingest_shortcut(db, uid, data)
        except ValueError as e:
            raise HTTPException(422, str(e))

    @app.get("/api/fit/whoop/connect")
    def whoop_connect(request: Request, ctx: Ctx = Depends(current)):
        try:
            return RedirectResponse(health.whoop_auth_url(db, U(ctx), f"{_base(request)}/api/fit/whoop/callback"), status_code=302)
        except LookupError as e:
            raise HTTPException(409, str(e))

    @app.get("/api/fit/whoop/callback")
    def whoop_callback(request: Request, code: str | None = None, state: str | None = None, error: str | None = None):
        if error or not code or not state:
            return RedirectResponse("/fit/#/connect?whoop=denied", status_code=302)
        try:
            uid = health.whoop_callback(db, code, state, f"{_base(request)}/api/fit/whoop/callback")
            health.whoop_sync(db, uid)
        except PermissionError:
            return RedirectResponse("/fit/#/connect?whoop=failed", status_code=302)
        return RedirectResponse("/fit/#/connect?whoop=ok", status_code=302)

    @app.post("/api/fit/whoop/sync")
    def whoop_sync(ctx: Ctx = Depends(current)):
        uid = U(ctx)
        if health.whoop_status(db, uid)["status"] != "connected":
            raise HTTPException(409, "WHOOP לא מחובר")
        return health.whoop_sync(db, uid)

    @app.delete("/api/fit/whoop")
    def whoop_off(ctx: Ctx = Depends(current)):
        health.whoop_disconnect(db, U(ctx))
        return {"ok": True}

    # ---------------------------------------------------------------- ייצוא וגיבוי
    @app.get("/api/fit/export.json")
    def export_json(ctx: Ctx = Depends(current)):
        return JSONResponse(S.export_all(db, U(ctx)), headers={"Content-Disposition": 'attachment; filename="myfit-backup.json"'})

    @app.get("/api/fit/export/meals.csv")
    def export_csv(ctx: Ctx = Depends(current)):
        uid = U(ctx)
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["תאריך", "שעה", "ארוחה", "מזון", "גרם", "קלוריות", "חלבון", "פחמימות", "שומן", "מקור"])
        for r in store.rows(db, """SELECT m.day, m.time, m.slot, i.name, i.grams, i.kcal, i.protein, i.carbs, i.fat, i.source FROM fit_items i
                                   JOIN fit_meals m ON m.id=i.meal_id WHERE m.user_id=? ORDER BY m.day, m.time""", (uid,)):
            w.writerow([r["day"], r["time"], S.SLOTS.get(r["slot"] or "", ""), r["name"], r["grams"], r["kcal"], r["protein"], r["carbs"], r["fat"], r["source"]])
        return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": 'attachment; filename="myfit-meals.csv"'})


def _base(request: Request) -> str:
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme
    return f"{proto}://{request.headers.get('host')}"


def _ai_status() -> dict[str, Any]:
    try:
        from ..intelligence import engines
        eng = engines.active_engine()
    except Exception:  # noqa: BLE001
        eng = None
    return {"status": "connected", "engine": eng.id} if eng else {"status": "not_configured", "needs": "GEMINI_API_KEY (חינם) בשרת"}
