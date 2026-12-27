"""MY FIT — טבלאות ועזרי גישה. כל שורה שייכת ל-user_id אחד; כל שאילתה מסננת לפיו."""
from __future__ import annotations

import json
import secrets
import time
from typing import Any

from ..db import Database

SCHEMA = """
CREATE TABLE IF NOT EXISTS fit_profile (user_id TEXT PRIMARY KEY, data_json TEXT NOT NULL, ingest_token TEXT, updated_at REAL NOT NULL);
CREATE TABLE IF NOT EXISTS fit_foods (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, name TEXT NOT NULL, brand TEXT, state TEXT,
    per100_json TEXT NOT NULL, source TEXT NOT NULL, source_ref TEXT, uses INTEGER NOT NULL DEFAULT 0, favorite INTEGER NOT NULL DEFAULT 0,
    created_at REAL NOT NULL);
CREATE INDEX IF NOT EXISTS fit_foods_user ON fit_foods(user_id);
CREATE TABLE IF NOT EXISTS fit_meals (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, day TEXT NOT NULL, time TEXT, slot TEXT, note TEXT, created_at REAL NOT NULL);
CREATE INDEX IF NOT EXISTS fit_meals_user_day ON fit_meals(user_id, day);
CREATE TABLE IF NOT EXISTS fit_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, meal_id INTEGER NOT NULL REFERENCES fit_meals(id) ON DELETE CASCADE, user_id TEXT NOT NULL,
    name TEXT NOT NULL, grams REAL NOT NULL, state TEXT, kcal REAL NOT NULL, protein REAL NOT NULL, carbs REAL NOT NULL, fat REAL NOT NULL,
    per100_json TEXT NOT NULL, source TEXT NOT NULL, source_ref TEXT);
CREATE TABLE IF NOT EXISTS fit_workouts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, day TEXT NOT NULL, start TEXT, end TEXT, title TEXT,
    groups_json TEXT, notes TEXT, created_at REAL NOT NULL);
CREATE INDEX IF NOT EXISTS fit_workouts_user_day ON fit_workouts(user_id, day);
CREATE TABLE IF NOT EXISTS fit_sets (
    id INTEGER PRIMARY KEY AUTOINCREMENT, workout_id INTEGER NOT NULL REFERENCES fit_workouts(id) ON DELETE CASCADE,
    exercise TEXT NOT NULL, idx INTEGER NOT NULL, weight REAL, reps INTEGER, rest_sec INTEGER);
CREATE TABLE IF NOT EXISTS fit_measures (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, day TEXT NOT NULL, data_json TEXT NOT NULL, created_at REAL NOT NULL);
CREATE TABLE IF NOT EXISTS fit_activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, source TEXT NOT NULL, kind TEXT NOT NULL, day TEXT NOT NULL,
    start TEXT, end TEXT, value REAL, meta_json TEXT, ext_id TEXT NOT NULL, updated_at REAL NOT NULL,
    UNIQUE(user_id, source, kind, ext_id));
CREATE INDEX IF NOT EXISTS fit_activity_user_day ON fit_activity(user_id, day);
CREATE TABLE IF NOT EXISTS fit_chat (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, meta_json TEXT, created_at REAL NOT NULL);
CREATE TABLE IF NOT EXISTS fit_tokens (user_id TEXT NOT NULL, provider TEXT NOT NULL, enc TEXT NOT NULL, meta_json TEXT, updated_at REAL NOT NULL, PRIMARY KEY (user_id, provider));
CREATE TABLE IF NOT EXISTS fit_oauth_state (state TEXT PRIMARY KEY, user_id TEXT NOT NULL, provider TEXT NOT NULL, created_at REAL NOT NULL);
"""

# הפרופיל ההתחלתי שהמשתמש מסר. ניתן לעריכה בכל עת; המערכת לא משנה יעדים בעצמה.
DEFAULT_PROFILE: dict[str, Any] = {
    "name": "", "age": 18, "sex": "male", "height_cm": 171,
    "goals": ["ירידה הדרגתית באחוזי השומן", "שמירה על מסת השריר", "בניית שריר ושיפור כוח", "שיפור הכושר והפעילות היומית", "שגרה שאפשר להתמיד בה"],
    "targets": {"kcal_min": 2450, "kcal_max": 2500, "protein": 180, "carbs": 260, "fat": 80},
    "workouts_per_week": 4, "measure_every_days": 42,
    "source_priority": {"workout": ["whoop", "apple", "manual"], "steps": ["apple", "whoop"], "active_kcal": ["apple", "whoop"], "weight": ["manual", "apple"]},
}
INITIAL_MEASURE = {"weight": 111.5, "belly": 117, "arm_r": 42, "arm_l": 44, "leg_r": 84, "leg_l": 75}

_ensured: set[str] = set()


def ensure(db: Database) -> None:
    if db.path in _ensured and db.path != ":memory:":
        return
    with db._conn() as c:
        c.executescript(SCHEMA)
    _ensured.add(db.path)


def j(x: Any) -> str:
    return json.dumps(x, ensure_ascii=False)


def uj(s: str | None, default: Any = None) -> Any:
    return json.loads(s) if s else default


def rows(db: Database, q: str, args: tuple = ()) -> list[dict]:
    with db._conn() as c:
        return [dict(r) for r in c.execute(q, args).fetchall()]


def one(db: Database, q: str, args: tuple = ()) -> dict | None:
    with db._conn() as c:
        r = c.execute(q, args).fetchone()
    return dict(r) if r else None


def exe(db: Database, q: str, args: tuple = ()) -> int:
    with db._conn() as c:
        cur = c.execute(q, args)
        return cur.lastrowid or cur.rowcount


def now() -> float:
    return time.time()


def profile(db: Database, uid: str) -> dict:
    """הפרופיל של המשתמש. בפעם הראשונה נוצר מהנתונים שמסר, כולל מדידה התחלתית מסומנת."""
    r = one(db, "SELECT data_json FROM fit_profile WHERE user_id=?", (uid,))
    if r:
        p = uj(r["data_json"], {})
        merged = {**DEFAULT_PROFILE, **p}
        merged["targets"] = {**DEFAULT_PROFILE["targets"], **(p.get("targets") or {})}
        return merged
    p = json.loads(json.dumps(DEFAULT_PROFILE))
    exe(db, "INSERT INTO fit_profile (user_id, data_json, ingest_token, updated_at) VALUES (?,?,?,?)", (uid, j(p), secrets.token_urlsafe(24), now()))
    from datetime import date
    exe(db, "INSERT INTO fit_measures (user_id, day, data_json, created_at) VALUES (?,?,?,?)",
        (uid, date.today().isoformat(), j({**INITIAL_MEASURE, "note": "מדידה התחלתית שמסרת — אפשר לתקן"}), now()))
    return p


def save_profile(db: Database, uid: str, data: dict) -> dict:
    cur = profile(db, uid)
    allowed = {"name", "age", "sex", "height_cm", "goals", "targets", "workouts_per_week", "measure_every_days", "source_priority"}
    for k, v in data.items():
        if k in allowed and v is not None:
            cur[k] = {**cur.get("targets", {}), **v} if k == "targets" else v
    exe(db, "UPDATE fit_profile SET data_json=?, updated_at=? WHERE user_id=?", (j(cur), now(), uid))
    return cur


def ingest_token(db: Database, uid: str, rotate: bool = False) -> str:
    profile(db, uid)
    if rotate:
        exe(db, "UPDATE fit_profile SET ingest_token=? WHERE user_id=?", (secrets.token_urlsafe(24), uid))
    return one(db, "SELECT ingest_token FROM fit_profile WHERE user_id=?", (uid,))["ingest_token"]


def user_for_token(db: Database, token: str) -> str | None:
    if not token or len(token) < 16:
        return None
    r = one(db, "SELECT user_id FROM fit_profile WHERE ingest_token=?", (token,))
    return r["user_id"] if r else None
