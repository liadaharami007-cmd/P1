"""MY FIT — חיבורים חיצוניים. רק נתונים שהתקבלו בפועל נשמרים ומוצגים.

Apple Health: אפליקציית ווב (PWA) לא יכולה לגשת ל-HealthKit — Apple מתירה זאת רק לאפליקציה מקורית. לכן שתי דרכים אמיתיות:
  1. העלאת קובץ הייצוא של אפליקציית Health (export.zip / export.xml).
  2. קיצור דרך (Shortcuts) באייפון ששולח כל יום צעדים / קלוריות פעילות / משקל / אימונים לכתובת אישית עם טוקן.
WHOOP: OAuth רשמי (WHOOP Developer API v2). דורש פעם אחת אפליקציה ב-developer.whoop.com ומשתני סביבה בשרת.
"""
from __future__ import annotations

import io
import os
import secrets
import zipfile
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlencode
from xml.etree import ElementTree as ET

import httpx

from ..db import Database
from .store import exe, j, now, one, rows, uj

# ------------------------------------------------------------------ שמירת פעילות (משותף לכל המקורות)


def upsert_activity(db: Database, uid: str, source: str, kind: str, day: str, value: float | None, ext_id: str,
                    start: str | None = None, end: str | None = None, meta: dict | None = None) -> None:
    exe(db, """INSERT INTO fit_activity (user_id, source, kind, day, start, end, value, meta_json, ext_id, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)
               ON CONFLICT(user_id, source, kind, ext_id) DO UPDATE SET day=excluded.day, start=excluded.start, end=excluded.end,
               value=excluded.value, meta_json=excluded.meta_json, updated_at=excluded.updated_at""",
        (uid, source, kind, day, start, end, value, j(meta or {}), ext_id, now()))


# ------------------------------------------------------------------ Apple Health: קובץ ייצוא
HK = {"HKQuantityTypeIdentifierStepCount": "steps", "HKQuantityTypeIdentifierActiveEnergyBurned": "active_kcal",
      "HKQuantityTypeIdentifierBodyMass": "weight", "HKQuantityTypeIdentifierRestingHeartRate": "resting_hr"}
WK = {"HKWorkoutActivityTypeTraditionalStrengthTraining": "אימון כוח", "HKWorkoutActivityTypeFunctionalStrengthTraining": "אימון כוח פונקציונלי",
      "HKWorkoutActivityTypeWalking": "הליכה", "HKWorkoutActivityTypeRunning": "ריצה", "HKWorkoutActivityTypeCycling": "אופניים",
      "HKWorkoutActivityTypeHighIntensityIntervalTraining": "אימון אינטרוולים", "HKWorkoutActivityTypeSwimming": "שחייה"}


def _day(s: str) -> str:
    return s[:10]


def _iso(s: str) -> str:
    """'2026-12-20 18:05:00 +0200' → ISO."""
    try:
        return datetime.strptime(s, "%Y-%m-%d %H:%M:%S %z").isoformat()
    except ValueError:
        return s


def import_apple_export(db: Database, uid: str, raw: bytes, days_back: int = 120) -> dict:
    """מפענח את ייצוא Apple Health. צעדים וקלוריות פעילות: לכל יום נלקח המקור (אייפון / שעון) עם הסכום הגבוה — לא סכום של שניהם,
    כי אותו צעד נרשם בשני המכשירים. אימונים נשמרים עם שעות, כדי שמניעת הכפילות מול WHOOP ומול רישום ידני תעבוד."""
    if raw[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            name = next((n for n in z.namelist() if n.endswith("export.xml")), None)
            if not name:
                raise ValueError("בקובץ ה-zip אין export.xml — צריך את הקובץ שאפליקציית Health מייצאת")
            fh: Any = z.open(name)
            return _parse(db, uid, fh, days_back)
    return _parse(db, uid, io.BytesIO(raw), days_back)


def _parse(db: Database, uid: str, fh: Any, days_back: int) -> dict:
    since = (date.today() - timedelta(days=days_back)).isoformat()
    sums: dict[tuple[str, str], dict[str, float]] = defaultdict(lambda: defaultdict(float))
    weights: dict[str, float] = {}
    rhr: dict[str, float] = {}
    n_w = 0
    try:
        for _ev, el in ET.iterparse(fh, events=("end",)):
            tag = el.tag
            if tag == "Record":
                kind = HK.get(el.get("type", ""))
                if kind:
                    d = _day(el.get("startDate", ""))
                    if d >= since:
                        try:
                            v = float(el.get("value", "0"))
                        except ValueError:
                            v = 0.0
                        if kind in ("steps", "active_kcal"):
                            if kind == "active_kcal" and el.get("unit") == "kJ":
                                v /= 4.184
                            sums[(kind, d)][el.get("sourceName", "?")] += v
                        elif kind == "weight":
                            weights[d] = v * (0.453592 if el.get("unit") == "lb" else 1)
                        elif kind == "resting_hr":
                            rhr[d] = v
                el.clear()
            elif tag == "Workout":
                d = _day(el.get("startDate", ""))
                if d >= since:
                    kcal = None
                    for st in el.iter("WorkoutStatistics"):
                        if st.get("type") == "HKQuantityTypeIdentifierActiveEnergyBurned" and st.get("sum"):
                            kcal = float(st.get("sum")) / (4.184 if st.get("unit") == "kJ" else 1)
                    if kcal is None and el.get("totalEnergyBurned"):
                        kcal = float(el.get("totalEnergyBurned"))
                    start, end = _iso(el.get("startDate", "")), _iso(el.get("endDate", ""))
                    upsert_activity(db, uid, "apple", "workout", d, None if kcal is None else round(kcal), f"w:{start}", start, end,
                                    {"title": WK.get(el.get("workoutActivityType", ""), "אימון"), "device": el.get("sourceName")})
                    n_w += 1
                el.clear()
    except ET.ParseError as e:
        raise ValueError(f"הקובץ לא נקרא כקובץ Apple Health תקין ({e})") from e
    n_days = set()
    for (kind, d), by_src in sums.items():
        src, val = max(by_src.items(), key=lambda kv: kv[1])
        upsert_activity(db, uid, "apple", kind, d, round(val), f"{kind}:{d}", meta={"device": src, "devices": len(by_src)})
        n_days.add(d)
    for d, v in weights.items():
        upsert_activity(db, uid, "apple", "weight", d, round(v, 1), f"weight:{d}")
    for d, v in rhr.items():
        upsert_activity(db, uid, "apple", "resting_hr", d, v, f"rhr:{d}")
    return {"ok": True, "days": len(n_days), "workouts": n_w, "weights": len(weights), "since": since}


def ingest_shortcut(db: Database, uid: str, data: dict) -> dict:
    """קליטה מקיצור דרך באייפון. גוף: {"date":"2026-12-27","steps":8123,"active_kcal":420,"weight":110.8,
    "workouts":[{"type":"אימון כוח","start":"...","end":"...","kcal":310}]}. רק שדות שנשלחו נשמרים."""
    d = str(data.get("date") or date.today().isoformat())[:10]
    try:
        date.fromisoformat(d)
    except ValueError as e:
        raise ValueError("תאריך לא תקין (YYYY-MM-DD)") from e
    saved = []
    for k in ("steps", "active_kcal", "weight", "resting_hr"):
        v = data.get(k)
        if v is not None and v != "":
            try:
                fv = float(str(v).replace(",", "."))
            except ValueError:
                continue
            upsert_activity(db, uid, "apple", k, d, round(fv, 1), f"{k}:{d}", meta={"via": "shortcut"})
            saved.append(k)
    for w in data.get("workouts") or []:
        if not w.get("start"):
            continue
        upsert_activity(db, uid, "apple", "workout", str(w["start"])[:10], w.get("kcal"), f"w:{w['start']}", w.get("start"), w.get("end"),
                        {"title": w.get("type") or "אימון", "via": "shortcut"})
        saved.append("workout")
    exe(db, "INSERT INTO fit_tokens (user_id, provider, enc, meta_json, updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id, provider) DO UPDATE SET meta_json=excluded.meta_json, updated_at=excluded.updated_at",
        (uid, "apple_shortcut", "-", j({"last": datetime.now().isoformat(timespec="seconds"), "fields": saved}), now()))
    return {"ok": True, "day": d, "saved": saved}


# ------------------------------------------------------------------ WHOOP (OAuth רשמי)
WHOOP_AUTH = "https://api.prod.whoop.com/oauth/oauth2/auth"
WHOOP_TOKEN = "https://api.prod.whoop.com/oauth/oauth2/token"
WHOOP_API = "https://api.prod.whoop.com/developer"
WHOOP_SCOPES = "offline read:recovery read:cycles read:workout read:sleep read:profile read:body_measurement"


def whoop_config() -> tuple[str | None, str | None]:
    return os.environ.get("P1_WHOOP_CLIENT_ID"), os.environ.get("P1_WHOOP_CLIENT_SECRET")


def _enc(data: dict) -> str:
    from ..integrations.accounts import _fernet
    return _fernet().encrypt(j(data).encode()).decode()


def _dec(s: str) -> dict:
    from ..integrations.accounts import _fernet
    return uj(_fernet().decrypt(s.encode()).decode(), {})


def whoop_status(db: Database, uid: str) -> dict:
    cid, sec = whoop_config()
    r = one(db, "SELECT meta_json, updated_at FROM fit_tokens WHERE user_id=? AND provider='whoop'", (uid,))
    if not (cid and sec):
        return {"status": "not_configured", "needs": "P1_WHOOP_CLIENT_ID + P1_WHOOP_CLIENT_SECRET בשרת (מ-developer.whoop.com)"}
    if not r:
        return {"status": "not_connected"}
    m = uj(r["meta_json"], {})
    return {"status": "connected", "last_sync": m.get("last_sync"), "last_error": m.get("last_error"), "counts": m.get("counts")}


def whoop_auth_url(db: Database, uid: str, redirect_uri: str) -> str:
    cid, sec = whoop_config()
    if not (cid and sec):
        raise LookupError("WHOOP לא מוגדר בשרת")
    state = secrets.token_urlsafe(24)
    exe(db, "INSERT INTO fit_oauth_state (state, user_id, provider, created_at) VALUES (?,?,?,?)", (state, uid, "whoop", now()))
    return f"{WHOOP_AUTH}?{urlencode({'client_id': cid, 'redirect_uri': redirect_uri, 'response_type': 'code', 'scope': WHOOP_SCOPES, 'state': state})}"


def whoop_callback(db: Database, code: str, state: str, redirect_uri: str, transport: httpx.BaseTransport | None = None) -> str:
    st = one(db, "SELECT user_id, created_at FROM fit_oauth_state WHERE state=? AND provider='whoop'", (state,))
    exe(db, "DELETE FROM fit_oauth_state WHERE state=?", (state,))
    if not st or now() - st["created_at"] > 900:
        raise PermissionError("קישור ההתחברות פג תוקף — נסו שוב")
    cid, sec = whoop_config()
    with httpx.Client(timeout=20, transport=transport) as c:
        r = c.post(WHOOP_TOKEN, data={"grant_type": "authorization_code", "code": code, "redirect_uri": redirect_uri, "client_id": cid, "client_secret": sec})
    if r.status_code != 200:
        raise PermissionError(f"WHOOP סירב להתחברות ({r.status_code})")
    _save_tokens(db, st["user_id"], r.json(), {})
    return st["user_id"]


def _save_tokens(db: Database, uid: str, tok: dict, meta: dict) -> None:
    data = {"access": tok["access_token"], "refresh": tok.get("refresh_token"), "exp": now() + int(tok.get("expires_in", 3600)) - 60}
    exe(db, """INSERT INTO fit_tokens (user_id, provider, enc, meta_json, updated_at) VALUES (?,?,?,?,?)
               ON CONFLICT(user_id, provider) DO UPDATE SET enc=excluded.enc, meta_json=excluded.meta_json, updated_at=excluded.updated_at""",
        (uid, "whoop", _enc(data), j(meta), now()))


def _access(db: Database, uid: str, c: httpx.Client) -> str:
    r = one(db, "SELECT enc, meta_json FROM fit_tokens WHERE user_id=? AND provider='whoop'", (uid,))
    if not r:
        raise LookupError("WHOOP לא מחובר")
    t = _dec(r["enc"])
    if now() < t["exp"]:
        return t["access"]
    if not t.get("refresh"):
        raise PermissionError("ההרשאה ל-WHOOP פגה — צריך להתחבר מחדש")
    cid, sec = whoop_config()
    rr = c.post(WHOOP_TOKEN, data={"grant_type": "refresh_token", "refresh_token": t["refresh"], "client_id": cid, "client_secret": sec, "scope": "offline"})
    if rr.status_code != 200:
        raise PermissionError("חידוש ההרשאה ל-WHOOP נכשל — צריך להתחבר מחדש")
    _save_tokens(db, uid, rr.json(), uj(r["meta_json"], {}))
    return rr.json()["access_token"]


def _pages(c: httpx.Client, token: str, path: str, start: str) -> list[dict]:
    out, nxt = [], None
    for _ in range(10):
        params = {"limit": 25, "start": start, **({"nextToken": nxt} if nxt else {})}
        r = c.get(f"{WHOOP_API}{path}", headers={"Authorization": f"Bearer {token}"}, params=params)
        r.raise_for_status()
        d = r.json()
        out += d.get("records", [])
        nxt = d.get("next_token") or d.get("nextToken")
        if not nxt:
            break
    return out


def _local_day(iso: str | None, offset: str | None) -> str:
    if not iso:
        return date.today().isoformat()
    t = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    if offset:
        sign = 1 if offset[0] == "+" else -1
        hh, mm = offset[1:].split(":")
        t = t.astimezone(timezone(sign * timedelta(hours=int(hh), minutes=int(mm))))
    return t.date().isoformat()


def whoop_sync(db: Database, uid: str, days: int = 14, transport: httpx.BaseTransport | None = None) -> dict:
    start = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    counts = {"cycles": 0, "workouts": 0, "recovery": 0, "sleep": 0}
    meta = uj((one(db, "SELECT meta_json FROM fit_tokens WHERE user_id=? AND provider='whoop'", (uid,)) or {}).get("meta_json"), {})
    try:
        with httpx.Client(timeout=25, transport=transport) as c:
            tok = _access(db, uid, c)
            for cy in _pages(c, tok, "/v2/cycle", start):
                sc = cy.get("score") or {}
                d = _local_day(cy.get("start"), cy.get("timezone_offset"))
                if sc.get("kilojoule") is not None:  # הוצאה כוללת ליום (כולל BMR) — נשמרת להשוואה, לא נוספת לחישוב
                    upsert_activity(db, uid, "whoop", "day_kcal", d, round(sc["kilojoule"] / 4.184), f"cycle:{cy['id']}", cy.get("start"), cy.get("end"))
                if sc.get("strain") is not None:
                    upsert_activity(db, uid, "whoop", "strain", d, round(sc["strain"], 1), f"strain:{cy['id']}")
                counts["cycles"] += 1
            for w in _pages(c, tok, "/v2/activity/workout", start):
                sc = w.get("score") or {}
                d = _local_day(w.get("start"), w.get("timezone_offset"))
                kcal = round(sc["kilojoule"] / 4.184) if sc.get("kilojoule") is not None else None
                upsert_activity(db, uid, "whoop", "workout", d, kcal, f"w:{w['id']}", w.get("start"), w.get("end"),
                                {"title": w.get("sport_name") or "אימון", "avg_hr": sc.get("average_heart_rate"), "max_hr": sc.get("max_heart_rate"),
                                 "strain": sc.get("strain")})
                counts["workouts"] += 1
            for rc in _pages(c, tok, "/v2/recovery", start):
                sc = rc.get("score") or {}
                if sc.get("recovery_score") is None:
                    continue
                d = _local_day(rc.get("created_at"), None)
                upsert_activity(db, uid, "whoop", "recovery", d, sc["recovery_score"], f"rec:{rc.get('cycle_id')}",
                                meta={"hrv": sc.get("hrv_rmssd_milli"), "rhr": sc.get("resting_heart_rate")})
                if sc.get("resting_heart_rate"):
                    upsert_activity(db, uid, "whoop", "resting_hr", d, sc["resting_heart_rate"], f"rhr:{rc.get('cycle_id')}")
                if sc.get("hrv_rmssd_milli"):
                    upsert_activity(db, uid, "whoop", "hrv", d, round(sc["hrv_rmssd_milli"], 1), f"hrv:{rc.get('cycle_id')}")
                counts["recovery"] += 1
            for sl in _pages(c, tok, "/v2/activity/sleep", start):
                sc = sl.get("score") or {}
                st = sc.get("stage_summary") or {}
                asleep = sum(st.get(k, 0) or 0 for k in ("total_light_sleep_time_milli", "total_slow_wave_sleep_time_milli", "total_rem_sleep_time_milli"))
                if not asleep:
                    continue
                d = _local_day(sl.get("end"), sl.get("timezone_offset"))
                upsert_activity(db, uid, "whoop", "sleep", d, round(asleep / 3_600_000, 2), f"sleep:{sl['id']}", sl.get("start"), sl.get("end"),
                                {"performance": sc.get("sleep_performance_percentage"), "nap": sl.get("nap")})
                counts["sleep"] += 1
        meta.update({"last_sync": datetime.now().isoformat(timespec="seconds"), "last_error": None, "counts": counts})
        ok = True
    except (httpx.HTTPError, PermissionError, LookupError) as e:
        meta.update({"last_error": str(e) if not isinstance(e, httpx.HTTPError) else f"שגיאת תקשורת עם WHOOP ({type(e).__name__})"})
        ok = False
    exe(db, "UPDATE fit_tokens SET meta_json=?, updated_at=? WHERE user_id=? AND provider='whoop'", (j(meta), now(), uid))
    return {"ok": ok, "counts": counts, "error": meta.get("last_error")}


def whoop_disconnect(db: Database, uid: str) -> None:
    exe(db, "DELETE FROM fit_tokens WHERE user_id=? AND provider='whoop'", (uid,))


def sources_status(db: Database, uid: str) -> dict:
    sh = one(db, "SELECT meta_json FROM fit_tokens WHERE user_id=? AND provider='apple_shortcut'", (uid,))
    ap = one(db, "SELECT MAX(updated_at) t, COUNT(*) n FROM fit_activity WHERE user_id=? AND source='apple'", (uid,))
    return {"whoop": whoop_status(db, uid),
            "apple": {"status": "receiving" if (ap and ap["n"]) else "not_connected", "records": ap["n"] if ap else 0,
                      "last": datetime.fromtimestamp(ap["t"]).isoformat(timespec="minutes") if ap and ap["t"] else None,
                      "shortcut": uj(sh["meta_json"], {}) if sh else None,
                      "healthkit_direct": "לא אפשרי באפליקציית ווב — Apple מתירה HealthKit רק לאפליקציה מקורית (דורש חשבון מפתח Apple, $99 לשנה)"}}
