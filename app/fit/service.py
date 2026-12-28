"""MY FIT — לוגיקה: יומן ארוחות, אימונים, מדידות, סיכום יומי/שבועי/תקופתי. הכל מסונן לפי משתמש."""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any

from ..db import Database
from . import calc
from .store import exe, j, now, one, profile, rows, uj

SLOTS = {"breakfast": "בוקר", "lunch": "צהריים", "dinner": "ערב", "snack": "נשנוש"}


def today() -> str:
    return date.today().isoformat()


def _slot_for(hhmm: str | None) -> str:
    h = int((hhmm or datetime.now().strftime("%H:%M"))[:2])
    return "breakfast" if h < 11 else "lunch" if h < 16 else "dinner" if h < 22 else "snack"


# ------------------------------------------------------------------ ארוחות
def add_meal(db: Database, uid: str, items: list[dict], day: str | None, time: str | None, slot: str | None, note: str | None) -> dict:
    if not items:
        raise ValueError("אין פריטים בארוחה")
    for it in items:
        if not it.get("per100") or it.get("grams") is None or float(it["grams"]) <= 0:
            raise ValueError(f"חסרים ערכים או כמות ל-{it.get('name', 'פריט')}")
    day = day or today()
    time = time or datetime.now().strftime("%H:%M")
    mid = exe(db, "INSERT INTO fit_meals (user_id, day, time, slot, note, created_at) VALUES (?,?,?,?,?,?)",
              (uid, day, time, slot or _slot_for(time), note, now()))
    from .nutrition import remember
    for it in items:
        v = calc.scale(it["per100"], float(it["grams"]))
        exe(db, """INSERT INTO fit_items (meal_id, user_id, name, grams, state, kcal, protein, carbs, fat, per100_json, source, source_ref)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
            (mid, uid, it["name"], float(it["grams"]), it.get("state"), v["kcal"], v["protein"], v["carbs"], v["fat"],
             j(it["per100"]), it.get("source") or "ידני", it.get("source_ref")))
        remember(db, uid, it["name"], it.get("state"), it["per100"], it.get("source") or "ידני", it.get("source_ref"), it.get("brand"))
    return meal(db, uid, mid)


def meal(db: Database, uid: str, mid: int) -> dict:
    m = one(db, "SELECT * FROM fit_meals WHERE id=? AND user_id=?", (mid, uid))
    if not m:
        raise KeyError("הארוחה לא נמצאה")
    m["items"] = rows(db, "SELECT * FROM fit_items WHERE meal_id=? ORDER BY id", (mid,))
    for it in m["items"]:
        it["per100"] = uj(it.pop("per100_json"))
    m["total"] = {k: round(sum(i[k] for i in m["items"]), 1) for k in calc.MACROS}
    m["slot_he"] = SLOTS.get(m["slot"] or "", "")
    return m


def meals_of(db: Database, uid: str, day: str) -> list[dict]:
    return [meal(db, uid, r["id"]) for r in rows(db, "SELECT id FROM fit_meals WHERE user_id=? AND day=? ORDER BY time, id", (uid, day))]


def update_item(db: Database, uid: str, item_id: int, grams: float | None, name: str | None) -> None:
    it = one(db, "SELECT * FROM fit_items WHERE id=? AND user_id=?", (item_id, uid))
    if not it:
        raise KeyError("הפריט לא נמצא")
    g = float(grams) if grams else it["grams"]
    v = calc.scale(uj(it["per100_json"]), g)
    exe(db, "UPDATE fit_items SET grams=?, name=?, kcal=?, protein=?, carbs=?, fat=? WHERE id=?",
        (g, name or it["name"], v["kcal"], v["protein"], v["carbs"], v["fat"], item_id))


def delete_meal(db: Database, uid: str, mid: int) -> bool:
    return exe(db, "DELETE FROM fit_meals WHERE id=? AND user_id=?", (mid, uid)) > 0


def delete_item(db: Database, uid: str, item_id: int) -> None:
    it = one(db, "SELECT meal_id FROM fit_items WHERE id=? AND user_id=?", (item_id, uid))
    if not it:
        raise KeyError("הפריט לא נמצא")
    exe(db, "DELETE FROM fit_items WHERE id=?", (item_id,))
    if not one(db, "SELECT 1 FROM fit_items WHERE meal_id=?", (it["meal_id"],)):
        exe(db, "DELETE FROM fit_meals WHERE id=?", (it["meal_id"],))


def intake(db: Database, uid: str, day: str) -> dict:
    r = one(db, "SELECT SUM(kcal) kcal, SUM(protein) protein, SUM(carbs) carbs, SUM(fat) fat FROM fit_items i JOIN fit_meals m ON m.id=i.meal_id WHERE m.user_id=? AND m.day=?",
            (uid, day)) or {}
    return {k: round(r.get(k) or 0, 1) for k in calc.MACROS}


# ------------------------------------------------------------------ אימונים
def add_workout(db: Database, uid: str, data: dict) -> dict:
    sets = data.get("sets") or []
    if not sets and not data.get("title"):
        raise ValueError("אימון צריך שם או לפחות סט אחד")
    day = data.get("day") or today()
    wid = exe(db, "INSERT INTO fit_workouts (user_id, day, start, end, title, groups_json, notes, created_at) VALUES (?,?,?,?,?,?,?,?)",
              (uid, day, data.get("start"), data.get("end"), data.get("title") or "אימון כוח", j(data.get("groups") or []), data.get("notes"), now()))
    _write_sets(db, wid, sets)
    return workout(db, uid, wid)


def _write_sets(db: Database, wid: int, sets: list[dict]) -> None:
    exe(db, "DELETE FROM fit_sets WHERE workout_id=?", (wid,))
    for i, s in enumerate(sets):
        if not (s.get("exercise") or "").strip():
            continue
        exe(db, "INSERT INTO fit_sets (workout_id, exercise, idx, weight, reps, rest_sec) VALUES (?,?,?,?,?,?)",
            (wid, s["exercise"].strip(), i, s.get("weight"), s.get("reps"), s.get("rest_sec")))


def update_workout(db: Database, uid: str, wid: int, data: dict) -> dict:
    w = one(db, "SELECT * FROM fit_workouts WHERE id=? AND user_id=?", (wid, uid))
    if not w:
        raise KeyError("האימון לא נמצא")
    exe(db, "UPDATE fit_workouts SET day=?, start=?, end=?, title=?, groups_json=?, notes=? WHERE id=?",
        (data.get("day") or w["day"], data.get("start", w["start"]), data.get("end", w["end"]), data.get("title") or w["title"],
         j(data.get("groups", uj(w["groups_json"], []))), data.get("notes", w["notes"]), wid))
    if "sets" in data:
        _write_sets(db, wid, data["sets"])
    return workout(db, uid, wid)


def workout(db: Database, uid: str, wid: int) -> dict:
    w = one(db, "SELECT * FROM fit_workouts WHERE id=? AND user_id=?", (wid, uid))
    if not w:
        raise KeyError("האימון לא נמצא")
    w["groups"] = uj(w.pop("groups_json"), [])
    w["sets"] = rows(db, "SELECT exercise, idx, weight, reps, rest_sec FROM fit_sets WHERE workout_id=? ORDER BY idx", (wid,))
    w["minutes"] = _minutes(w.get("start"), w.get("end"))
    w["volume"] = round(sum((s["weight"] or 0) * (s["reps"] or 0) for s in w["sets"]))
    return w


def _minutes(a: str | None, b: str | None) -> float | None:
    try:
        if a and b:
            t0, t1 = datetime.fromisoformat(a), datetime.fromisoformat(b)
            return max(0.0, (t1 - t0).total_seconds() / 60)
    except ValueError:
        pass
    return None


def delete_workout(db: Database, uid: str, wid: int) -> bool:
    return exe(db, "DELETE FROM fit_workouts WHERE id=? AND user_id=?", (wid, uid)) > 0


def workouts_of(db: Database, uid: str, day: str | None = None, limit: int = 60) -> list[dict]:
    if day:
        ids = rows(db, "SELECT id FROM fit_workouts WHERE user_id=? AND day=? ORDER BY start, id", (uid, day))
    else:
        ids = rows(db, "SELECT id FROM fit_workouts WHERE user_id=? ORDER BY day DESC, id DESC LIMIT ?", (uid, limit))
    return [workout(db, uid, r["id"]) for r in ids]


def exercise_progress(db: Database, uid: str) -> list[dict]:
    """לכל תרגיל: שיא, הסט הטוב בכל אימון, ומגמה (משתפר / יציב / תקוע) לפי 4 האימונים האחרונים — בלי לחץ על אימון בודד."""
    data = rows(db, """SELECT s.exercise, w.day, MAX(s.weight) w, s.reps r, s.weight sw FROM fit_sets s JOIN fit_workouts w ON w.id=s.workout_id
                       WHERE w.user_id=? GROUP BY s.exercise, w.id, s.id ORDER BY w.day""", (uid,))
    by: dict[str, dict[str, float]] = {}
    for d in data:
        e = calc.e1rm(d["sw"], d["r"])
        if e is None:
            continue
        best = by.setdefault(d["exercise"], {})
        best[d["day"]] = max(best.get(d["day"], 0), e)
    out = []
    for ex, days in by.items():
        seq = [days[k] for k in sorted(days)]
        last4 = seq[-4:]
        if len(last4) >= 2:
            ch = (last4[-1] - last4[0]) / last4[0]
            trend = "משתפר" if ch >= 0.025 else "תקוע" if len(last4) >= 4 and ch <= 0.0 else "יציב"
        else:
            trend = "מעט נתונים"
        top = rows(db, """SELECT s.weight, s.reps, w.day FROM fit_sets s JOIN fit_workouts w ON w.id=s.workout_id WHERE w.user_id=? AND s.exercise=?
                         ORDER BY s.weight DESC, s.reps DESC LIMIT 1""", (uid, ex))
        out.append({"exercise": ex, "sessions": len(seq), "trend": trend, "series": [{"day": k, "e1rm": days[k]} for k in sorted(days)],
                    "pr": top[0] if top else None})
    out.sort(key=lambda x: -x["sessions"])
    return out


def compare_last(db: Database, uid: str, exercise: str) -> dict | None:
    """השוואה לאימון הקודם באותו תרגיל: 40×10 ← 42.5×10 = שיפור."""
    ws = rows(db, """SELECT w.id, w.day FROM fit_workouts w JOIN fit_sets s ON s.workout_id=w.id WHERE w.user_id=? AND s.exercise=?
                     GROUP BY w.id ORDER BY w.day DESC, w.id DESC LIMIT 2""", (uid, exercise))
    if len(ws) < 2:
        return None

    def best(wid: int) -> dict:
        r = one(db, "SELECT weight, reps FROM fit_sets WHERE workout_id=? AND exercise=? ORDER BY weight DESC, reps DESC LIMIT 1", (wid, exercise))
        return {**r, "e1rm": calc.e1rm(r["weight"], r["reps"])}

    cur, prev = best(ws[0]["id"]), best(ws[1]["id"])
    better = (cur["e1rm"] or 0) > (prev["e1rm"] or 0)
    return {"exercise": exercise, "current": cur, "previous": {**prev, "day": ws[1]["day"]}, "improved": better}


# ------------------------------------------------------------------ מדידות
def add_measure(db: Database, uid: str, day: str | None, data: dict) -> dict:
    keys = {"weight", "belly", "waist", "chest", "arm_r", "arm_l", "leg_r", "leg_l", "note", "photo"}
    clean = {k: v for k, v in data.items() if k in keys and v not in (None, "")}
    if not any(k in clean for k in keys - {"note", "photo"}):
        raise ValueError("צריך לפחות מדידה אחת")
    if clean.get("photo") and len(clean["photo"]) > 2_500_000:
        raise ValueError("התמונה גדולה מדי (עד ~1.8MB)")
    mid = exe(db, "INSERT INTO fit_measures (user_id, day, data_json, created_at) VALUES (?,?,?,?)", (uid, day or today(), j(clean), now()))
    return {"id": mid, "day": day or today(), **clean}


def measures(db: Database, uid: str, with_photos: bool = False) -> list[dict]:
    out = []
    for r in rows(db, "SELECT id, day, data_json FROM fit_measures WHERE user_id=? ORDER BY day, id", (uid,)):
        d = uj(r["data_json"], {})
        if not with_photos and d.get("photo"):
            d["photo"] = True
        out.append({"id": r["id"], "day": r["day"], **d})
    return out


def update_measure(db: Database, uid: str, mid: int, data: dict) -> None:
    r = one(db, "SELECT data_json FROM fit_measures WHERE id=? AND user_id=?", (mid, uid))
    if not r:
        raise KeyError("המדידה לא נמצאה")
    d = uj(r["data_json"], {})
    d.update({k: v for k, v in data.items() if k not in ("id", "day")})
    exe(db, "UPDATE fit_measures SET data_json=?, day=COALESCE(?, day) WHERE id=?", (j(d), data.get("day"), mid))


def delete_measure(db: Database, uid: str, mid: int) -> bool:
    return exe(db, "DELETE FROM fit_measures WHERE id=? AND user_id=?", (mid, uid)) > 0


def latest_weight(db: Database, uid: str, day: str | None = None) -> tuple[float | None, str | None]:
    day = day or today()
    m = [x for x in measures(db, uid) if x.get("weight") and x["day"] <= day]
    a = one(db, "SELECT value, day FROM fit_activity WHERE user_id=? AND kind='weight' AND day<=? ORDER BY day DESC LIMIT 1", (uid, day))
    cands = ([(m[-1]["day"], float(m[-1]["weight"]), "מדידה")] if m else []) + ([(a["day"], a["value"], "Apple Health")] if a else [])
    if not cands:
        return None, None
    d, w, src = max(cands, key=lambda c: c[0])
    return w, f"{src} · {d}"


# ------------------------------------------------------------------ פעילות (מקורות חיצוניים) + סיכום היום
def activity(db: Database, uid: str, day: str) -> dict:
    p = profile(db, uid)
    pr = p.get("source_priority") or {}
    acts = rows(db, "SELECT * FROM fit_activity WHERE user_id=? AND day=?", (uid, day))

    def pick(kind: str) -> dict | None:
        cands = [a for a in acts if a["kind"] == kind]
        order = pr.get(kind, ["apple", "whoop"])
        cands.sort(key=lambda a: order.index(a["source"]) if a["source"] in order else 99)
        return cands[0] if cands else None

    steps, act_kcal = pick("steps"), pick("active_kcal")
    ws = [{"source": "manual", "ref": w["id"], "title": w["title"], "start": w["start"], "end": w["end"], "minutes": w["minutes"], "kcal": None}
          for w in workouts_of(db, uid, day)]
    for a in acts:
        if a["kind"] == "workout":
            m = uj(a["meta_json"], {})
            ws.append({"source": a["source"], "ref": a["ext_id"], "title": m.get("title") or "אימון", "start": a["start"], "end": a["end"],
                       "minutes": _minutes(a["start"], a["end"]), "kcal": a["value"], "avg_hr": m.get("avg_hr")})
    ws = calc.dedupe_workouts(ws, pr.get("workout", ["whoop", "apple", "manual"]))
    extra = {k: pick(k) for k in ("resting_hr", "sleep", "recovery", "strain", "hrv")}
    return {"steps": steps, "active_kcal": act_kcal, "workouts": ws, **extra}


def day_summary(db: Database, uid: str, day: str | None = None) -> dict[str, Any]:
    day = day or today()
    p = profile(db, uid)
    t = p["targets"]
    got = intake(db, uid, day)
    w, w_src = latest_weight(db, uid, day)
    act = activity(db, uid, day)
    energy = calc.day_energy(profile=p, weight=w, intake_kcal=got["kcal"], steps=act["steps"]["value"] if act["steps"] else None,
                             active_kcal=act["active_kcal"]["value"] if act["active_kcal"] else None, workouts=act["workouts"])
    target_kcal = round((t["kcal_min"] + t["kcal_max"]) / 2)
    trained = any(not x["duplicate_of"] for x in act["workouts"])
    return {"day": day, "profile": {"name": p.get("name"), "goals": p["goals"]}, "targets": t, "intake": got,
            "remaining": {"kcal_min": round(t["kcal_min"] - got["kcal"]), "kcal_max": round(t["kcal_max"] - got["kcal"]),
                          "protein": round(t["protein"] - got["protein"], 1), "carbs": round(t["carbs"] - got["carbs"], 1), "fat": round(t["fat"] - got["fat"], 1)},
            "target_kcal": target_kcal, "weight": w, "weight_source": w_src, "energy": energy, "activity": act, "trained": trained,
            "meals": meals_of(db, uid, day), "summary": _sentence(got, t, trained, energy)}


def _sentence(got: dict, t: dict, trained: bool, e: dict) -> str:
    if not got["kcal"]:
        return "עוד לא נרשמו ארוחות היום." + (" יש אימון היום." if trained else "")
    parts = [f"אכלת {round(got['kcal'])} מתוך {t['kcal_min']}–{t['kcal_max']} קק\"ל"]
    pl = round(t["protein"] - got["protein"])
    parts.append(f"חסרים {pl} ג' חלבון" if pl > 0 else "יעד החלבון הושג")
    if trained:
        parts.append("ביצעת אימון")
    return " · ".join(parts) + "."


def week_summary(db: Database, uid: str, end: str | None = None) -> dict:
    end_d = date.fromisoformat(end or today())
    days = [(end_d - timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
    per = [{"day": d, **intake(db, uid, d)} for d in days]
    logged = [x for x in per if x["kcal"]]
    n_w = one(db, "SELECT COUNT(*) n FROM fit_workouts WHERE user_id=? AND day BETWEEN ? AND ?", (uid, days[0], days[-1]))["n"]
    steps = rows(db, "SELECT day, MAX(value) v FROM fit_activity WHERE user_id=? AND kind='steps' AND day BETWEEN ? AND ? GROUP BY day", (uid, days[0], days[-1]))
    ms = [m for m in measures(db, uid) if m.get("weight")]
    prog = [x for x in exercise_progress(db, uid) if x["trend"] == "משתפר"]
    avg = {k: round(sum(x[k] for x in logged) / len(logged), 1) if logged else None for k in calc.MACROS}
    t = profile(db, uid)["targets"]
    points = []
    if logged and avg["protein"] is not None and avg["protein"] < t["protein"] * 0.85:
        points.append(f"ממוצע החלבון {avg['protein']:.0f} ג' — כדאי להוסיף מקור חלבון לארוחה אחת ביום")
    if n_w < profile(db, uid).get("workouts_per_week", 4) and n_w > 0:
        points.append(f"{n_w} אימונים השבוע — טוב; אם מתאים, עוד אימון אחד יקרב ליעד השבועי")
    return {"from": days[0], "to": days[-1], "days": per, "logged_days": len(logged), "avg": avg, "workouts": n_w,
            "avg_steps": round(sum(s["v"] for s in steps) / len(steps)) if steps else None,
            "weight_trend": [{"day": m["day"], "weight": m["weight"]} for m in ms[-6:]], "improving": [x["exercise"] for x in prog[:5]], "points": points}


def period_summary(db: Database, uid: str) -> dict:
    ms = measures(db, uid)
    first, last = (ms[0], ms[-1]) if ms else (None, None)
    diff = {}
    if first and last and first is not last:
        for k in ("weight", "belly", "waist", "chest", "arm_r", "arm_l", "leg_r", "leg_l"):
            if first.get(k) is not None and last.get(k) is not None:
                diff[k] = round(float(last[k]) - float(first[k]), 1)
    months = rows(db, """SELECT substr(m.day,1,7) mon, ROUND(SUM(i.kcal)/COUNT(DISTINCT m.day)) kcal, ROUND(SUM(i.protein)/COUNT(DISTINCT m.day)) protein,
                         COUNT(DISTINCT m.day) days FROM fit_meals m JOIN fit_items i ON i.meal_id=m.id WHERE m.user_id=? GROUP BY mon ORDER BY mon""", (uid,))
    wk = rows(db, "SELECT substr(day,1,7) mon, COUNT(*) n FROM fit_workouts WHERE user_id=? GROUP BY mon ORDER BY mon", (uid,))
    return {"first": first, "last": last, "diff": diff, "nutrition_by_month": months, "workouts_by_month": wk,
            "exercises": exercise_progress(db, uid)[:8]}


def history(db: Database, uid: str, day: str) -> dict:
    return {"day": day, "meals": meals_of(db, uid, day), "workouts": workouts_of(db, uid, day),
            "activity": rows(db, "SELECT source, kind, start, end, value, meta_json, updated_at FROM fit_activity WHERE user_id=? AND day=?", (uid, day)),
            "measures": [m for m in measures(db, uid) if m["day"] == day], "intake": intake(db, uid, day)}


def export_all(db: Database, uid: str) -> dict:
    return {"exported_at": datetime.now().isoformat(timespec="seconds"), "profile": profile(db, uid),
            "meals": [meal(db, uid, r["id"]) for r in rows(db, "SELECT id FROM fit_meals WHERE user_id=? ORDER BY day, time", (uid,))],
            "workouts": workouts_of(db, uid, None, 100000), "measures": measures(db, uid, with_photos=False),
            "activity": rows(db, "SELECT source, kind, day, start, end, value, meta_json FROM fit_activity WHERE user_id=? ORDER BY day", (uid,)),
            "foods": rows(db, "SELECT name, brand, state, per100_json, source, source_ref, uses, favorite FROM fit_foods WHERE user_id=?", (uid,)),
            "coach": rows(db, "SELECT role, text, created_at FROM fit_chat WHERE user_id=? ORDER BY id", (uid,))}


# ------------------------------------------------------------------ הזנה ידנית של פעילות/התאוששות + סדרות לגרפים
AKINDS = {"steps": "צעדים", "active_kcal": "קלוריות פעילות", "sleep": "שעות שינה", "recovery": "התאוששות %", "strain": "Strain",
          "resting_hr": "דופק במנוחה", "hrv": "HRV", "weight": "משקל"}
ALIMITS = {"steps": (0, 100000), "active_kcal": (0, 6000), "sleep": (0, 16), "recovery": (0, 100), "strain": (0, 21),
           "resting_hr": (25, 150), "hrv": (5, 300), "weight": (30, 300)}


def add_activity(db: Database, uid: str, kind: str, value: float | None, day: str | None) -> dict:
    """נתון שהמשתמש הזין בעצמו (מקור manual — תמיד אחרון בעדיפות מול WHOOP / Apple). value ריק = מחיקת ההזנה."""
    if kind not in AKINDS:
        raise ValueError("סוג נתון לא מוכר")
    day = day or today()
    if value is None:
        exe(db, "DELETE FROM fit_activity WHERE user_id=? AND source='manual' AND kind=? AND day=?", (uid, kind, day))
        return {"ok": True, "removed": True}
    lo, hi = ALIMITS[kind]
    if not lo <= float(value) <= hi:
        raise ValueError(f"{AKINDS[kind]}: ערך לא הגיוני ({lo}–{hi})")
    from .health import upsert_activity
    upsert_activity(db, uid, "manual", kind, day, float(value), f"{kind}:{day}")
    return {"ok": True}


def series(db: Database, uid: str, kind: str, days: int = 30) -> list[dict]:
    """נקודות לגרף — רק ימים שיש בהם נתון אמיתי."""
    days = max(1, min(400, int(days or 30)))
    frm = (date.today() - timedelta(days=days - 1)).isoformat()
    if kind == "weight":
        pts: dict[str, float] = {}
        for m in measures(db, uid):
            if m.get("weight") and m["day"] >= frm:
                pts[m["day"]] = float(m["weight"])
        for a in rows(db, "SELECT day, value FROM fit_activity WHERE user_id=? AND kind='weight' AND day>=?", (uid, frm)):
            pts.setdefault(a["day"], a["value"])
        return [{"d": d, "v": pts[d]} for d in sorted(pts)]
    if kind in calc.MACROS:
        ds = [r["day"] for r in rows(db, "SELECT DISTINCT day FROM fit_meals WHERE user_id=? AND day>=? ORDER BY day", (uid, frm))]
        return [x for x in ({"d": d, "v": intake(db, uid, d)[kind]} for d in ds) if x["v"] > 0]
    if kind == "volume":
        by: dict[str, float] = {}
        for w in workouts_of(db, uid, None, 100000):
            if w["day"] >= frm:
                by[w["day"]] = by.get(w["day"], 0) + w["volume"]
        return [{"d": d, "v": by[d]} for d in sorted(by)]
    if kind == "tdee":
        ds = {r["day"] for r in rows(db, "SELECT day FROM fit_activity WHERE user_id=? AND day>=? UNION SELECT day FROM fit_meals WHERE user_id=? AND day>=?", (uid, frm, uid, frm))}
        return [x for x in ({"d": d, "v": day_summary(db, uid, d)["energy"]["tdee"]} for d in sorted(ds)) if x["v"]]
    out = []
    for r in rows(db, "SELECT DISTINCT day FROM fit_activity WHERE user_id=? AND kind=? AND day>=? ORDER BY day", (uid, kind, frm)):
        a = activity(db, uid, r["day"]).get(kind)
        if a and a.get("value") is not None:
            out.append({"d": r["day"], "v": a["value"], "src": a["source"]})
    return out


def last_performance(db: Database, uid: str, exclude: int | None = None) -> dict:
    """הביצוע האחרון בכל תרגיל — לאימון חי ("בפעם הקודמת: 40×10, 40×9")."""
    out: dict[str, dict] = {}
    for w in workouts_of(db, uid, None, 400):
        if w["id"] == exclude:
            continue
        seen: dict[str, list] = {}
        for st in w["sets"]:
            seen.setdefault(st["exercise"], []).append({"weight": st["weight"], "reps": st["reps"]})
        for ex, sets in seen.items():
            out.setdefault(ex, {"day": w["day"], "sets": sets})
    return out
