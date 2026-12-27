"""MY FIT — AI Coach. עונה רק מתוך הנתונים בבסיס הנתונים. בלי מודל מחובר: מנוע כללים לשאלות הנפוצות. עם Gemini: כל שאלה,
כשהמודל מקבל את ההקשר האמיתי (פרופיל, היום, השבוע, אימונים, מדידות, שיחות קודמות) ומונחה לא להמציא."""
from __future__ import annotations

import json
import re
from datetime import date, timedelta
from typing import Any

from ..db import Database
from . import service as S
from .store import exe, j, now, profile, rows

SYSTEM = ("אתה AI Coach אישי באפליקציית MY FIT. דבר עברית פשוטה, חמה, מקצועית ולא שיפוטית. קצר וברור. "
          "השתמש רק בנתונים שב-CONTEXT. אסור להמציא קלוריות, ערכים תזונתיים, צעדים, שינה או התאוששות. "
          "אם חסר נתון — אמור שחסר ושאל שאלה קצרה אחת. הוצאה קלורית היא הערכה: אמור זאת וציין טווח. "
          "אל תשנה יעדים ואל תציע להוסיף קלוריות אכילה בגלל אימון. בלי לחץ ובלי ביקורת על חריגה; הסתכל על התמונה הכוללת. "
          "אל תיתן אבחנה רפואית.")
SCHEMA = {"type": "object", "properties": {"answer": {"type": "string"}, "used": {"type": "array", "items": {"type": "string"}},
          "question": {"type": "string"}}, "required": ["answer", "used"], "additionalProperties": False}


def context(db: Database, uid: str) -> dict[str, Any]:
    d = S.day_summary(db, uid)
    wk = S.week_summary(db, uid)
    yest = (date.today() - timedelta(days=1)).isoformat()
    return {"profile": profile(db, uid), "today": {k: d[k] for k in ("day", "intake", "remaining", "targets", "weight", "energy", "trained")},
            "today_meals": [{"time": m["time"], "items": [(i["name"], i["grams"], i["kcal"], i["protein"]) for i in m["items"]]} for m in d["meals"]],
            "today_activity": {k: (v["value"] if isinstance(v, dict) and v else None) for k, v in d["activity"].items() if k != "workouts"},
            "today_workouts": [{k: w.get(k) for k in ("source", "title", "minutes", "kcal", "duplicate_of")} for w in d["activity"]["workouts"]],
            "yesterday_intake": S.intake(db, uid, yest), "week": wk, "exercises": S.exercise_progress(db, uid)[:10],
            "measures": S.measures(db, uid)[-4:], "recent_workouts": [{"day": w["day"], "title": w["title"], "sets": w["sets"][:12]} for w in S.workouts_of(db, uid, None, 6)],
            "frequent_foods": rows(db, "SELECT name, state, per100_json, uses FROM fit_foods WHERE user_id=? ORDER BY uses DESC LIMIT 12", (uid,))}


def _r(x: float | None) -> str:
    return "—" if x is None else f"{round(x):,}"


def rules_answer(db: Database, uid: str, q: str) -> dict:
    d = S.day_summary(db, uid)
    got, rem, t, e, act = d["intake"], d["remaining"], d["targets"], d["energy"], d["activity"]
    s = q.replace("?", "").strip()
    has = lambda *w: any(x in s for x in w)  # noqa: E731
    if has("חלבון חסר", "כמה חלבון", "חלבון נשאר"):
        return {"answer": f"היום אכלת {got['protein']:.0f} ג' חלבון מתוך {t['protein']}. " + (f"חסרים עוד {rem['protein']:.0f} ג'." if rem["protein"] > 0 else "הגעת ליעד 👏"),
                "used": ["יומן הארוחות של היום", "יעד החלבון"]}
    if has("מה כדאי לי לאכול", "מה לאכול", "מה אכול"):
        foods = rows(db, "SELECT name, state, per100_json FROM fit_foods WHERE user_id=? ORDER BY uses DESC LIMIT 30", (uid,))
        rich = sorted(((f["name"], json.loads(f["per100_json"])) for f in foods), key=lambda x: -(x[1]["protein"] / max(x[1]["kcal"], 1)))
        rich = [x for x in rich if x[1]["protein"] / max(x[1]["kcal"], 1) >= 0.10]  # רק מזונות עשירים בחלבון (≥10 ג' ל-100 קק"ל)
        if rem["kcal_max"] <= 0:
            return {"answer": "הגעת ליעד הקלוריות של היום. אם אתה רעב — משהו קל ועשיר בחלבון או ירקות יסתדר טוב.", "used": ["יומן היום"]}
        tip = ""
        if rem["protein"] > 25 and rich:
            n, p = rich[0]
            g = min(250, round(rem["protein"] / max(p["protein"], 1) * 100 / 10) * 10)
            tip = f" למשל {g} ג' {n} — כ-{round(p['protein'] * g / 100)} ג' חלבון ו-{round(p['kcal'] * g / 100)} קק\"ל (לפי הערכים ששמרת)."
        return {"answer": f"נשארו לך כ-{_r(rem['kcal_min'])}–{_r(rem['kcal_max'])} קק\"ל ו-{max(0, rem['protein']):.0f} ג' חלבון." + (tip or " כדאי לבחור ארוחה עם מקור חלבון."),
                "used": ["יומן היום", "המזונות שאתה אוכל בדרך כלל"]}
    if has("קלוריות אכלתי", "כמה אכלתי", "אכלתי מספיק", "כמה קלוריות"):
        if has("הוצאתי", "שרפתי", "שורף"):
            pass
        else:
            ok = "בטווח היעד" if t["kcal_min"] <= got["kcal"] <= t["kcal_max"] else ("מתחת ליעד" if got["kcal"] < t["kcal_min"] else "מעל היעד")
            return {"answer": f"היום אכלת {_r(got['kcal'])} קק\"ל ({ok}: {t['kcal_min']}–{t['kcal_max']}). חלבון {got['protein']:.0f}/{t['protein']} ג', פחמימות {got['carbs']:.0f}/{t['carbs']}, שומן {got['fat']:.0f}/{t['fat']}.",
                    "used": ["יומן הארוחות של היום"]}
    if has("במנוחה", "bmr", "BMR", "חילוף חומרים"):
        return {"answer": f"לפי הנוסחה (Mifflin-St Jeor) ומשקל {d['weight']} ק\"ג, הגוף שלך שורף במנוחה כ-{_r(e['bmr'])} קק\"ל ביום. זו הערכה, לא מדידה.",
                "used": ["פרופיל", f"משקל ({d['weight_source']})"]}
    if has("שרפתי באימון", "באימון"):
        ws = [w for w in act["workouts"] if not w["duplicate_of"]]
        if not ws:
            return {"answer": "לא נרשם אימון היום.", "used": ["אימונים", "חיבורים"]}
        lines = [f"{w['title']}: {('כ-' + _r(w['kcal']) + ' קק\"ל') if w.get('kcal') is not None else 'אין נתון שריפה'} ({'WHOOP' if w['source'] == 'whoop' else 'Apple' if w['source'] == 'apple' else 'הערכה לפי משך'})" for w in ws]
        return {"answer": " · ".join(lines), "used": ["אימונים (בלי כפילויות בין מקורות)"]}
    if has("הוצאתי", "שרפתי", "שורף", "גירעון", "גרעון"):
        if e["tdee"] is None:
            rng = e.get("range")
            return {"answer": (f"אין מספיק נתוני פעילות להיום, אז ההוצאה המשוערת רחבה: כ-{_r(rng[0])}–{_r(rng[1])} קק\"ל. " if rng else "") +
                    "חיבור צעדים מ-Apple Health יחדד את ההערכה.", "used": ["BMR", "אימונים"], "question": "תרצה לחבר את Apple Health דרך קיצור הדרך?"}
        bal = e["balance"]
        return {"answer": f"הוצאה משוערת היום: כ-{_r(e['tdee'])} קק\"ל (טווח {_r(e['range'][0])}–{_r(e['range'][1])}, ביטחון {e['confidence']}). "
                f"אכלת {_r(got['kcal'])} — " + ("גירעון משוער" if bal < 0 else "עודף משוער") + f" של כ-{_r(abs(bal))} קק\"ל.",
                "used": ["BMR", "פעילות יומית", "אימונים", "עיכול (10% מהאכילה)"]}
    if has("צעדים"):
        st = act["steps"]
        return {"answer": f"היום: {_r(st['value'])} צעדים (מקור: {'Apple Health' if st['source'] == 'apple' else st['source']})." if st else "לא התקבלו נתוני צעדים להיום. אפשר לחבר Apple Health בקיצור דרך.",
                "used": ["Apple Health"] if st else []}
    if has("התאוששות", "recovery", "ישנתי", "שינה"):
        rec, sl = act.get("recovery"), act.get("sleep")
        if not rec and not sl:
            return {"answer": "אין לי נתוני שינה או התאוששות — הם מגיעים מ-WHOOP, שעדיין לא מחובר.", "used": []}
        parts = ([f"התאוששות {rec['value']:.0f}%"] if rec else []) + ([f"שינה {sl['value']:.1f} שעות"] if sl else [])
        return {"answer": "לפי WHOOP: " + " · ".join(parts) + ".", "used": ["WHOOP"]}
    if has("התקדמתי", "מתחזק", "התקדמות", "חודש הקודם"):
        ex = S.exercise_progress(db, uid)
        if not ex:
            return {"answer": "עוד אין מספיק אימונים מתועדים כדי לראות התקדמות. אחרי 2–3 אימונים באותם תרגילים אראה לך מגמה.", "used": ["אימונים"]}
        up = [x["exercise"] for x in ex if x["trend"] == "משתפר"]
        flat = [x["exercise"] for x in ex if x["trend"] == "תקוע"]
        return {"answer": (f"משתפר ב: {', '.join(up[:4])}. " if up else "") + (f"יציב/תקוע ב: {', '.join(flat[:3])} — זה טבעי, אפשר לשנות טווח חזרות או להוסיף סט. " if flat else "") +
                "ההשוואה לפי הכוח המשוער לחזרה אחת, על פני כמה אימונים — לא אימון בודד.", "used": ["היסטוריית סטים"]}
    return {"answer": "", "used": [], "intent": "unknown"}


async def ask(db: Database, uid: str, q: str) -> dict:
    exe(db, "INSERT INTO fit_chat (user_id, role, text, created_at) VALUES (?,?,?,?)", (uid, "user", q[:2000], now()))
    base = rules_answer(db, uid, q)
    engine = "rules"
    try:
        from ..intelligence import engines
        eng = engines.active_engine()
    except Exception:  # noqa: BLE001
        eng = None
    if eng:
        hist = rows(db, "SELECT role, text FROM fit_chat WHERE user_id=? ORDER BY id DESC LIMIT 10", (uid,))[::-1]
        payload = {"question": q, "CONTEXT": context(db, uid), "conversation": hist, "rules_engine_answer": base.get("answer")}
        try:
            data, _ = await eng.structured(system=SYSTEM, content=[{"type": "text", "text": json.dumps(payload, ensure_ascii=False, default=str)}],
                                           schema=SCHEMA, effort="low", max_tokens=1200)
            if data and data.get("answer"):
                base = {"answer": data["answer"], "used": data.get("used") or [], "question": data.get("question")}
                engine = f"{eng.id}"
        except Exception as e:  # noqa: BLE001
            base["engine_error"] = f"המודל לא זמין ({type(e).__name__}) — הוצגה תשובה ממנוע הכללים"
    if not base.get("answer"):
        base["answer"] = ("אני יודע לענות כרגע על: כמה אכלתי, כמה חלבון חסר, מה לאכול עכשיו, כמה הוצאתי / גירעון, BMR, שריפה באימון, צעדים, "
                          "שינה והתאוששות, והתקדמות באימונים. חיבור מודל AI (Gemini, חינמי) יאפשר כל שאלה.")
    base["engine"] = engine
    exe(db, "INSERT INTO fit_chat (user_id, role, text, meta_json, created_at) VALUES (?,?,?,?,?)",
        (uid, "coach", base["answer"], j({"used": base.get("used"), "engine": engine}), now()))
    return base


def history(db: Database, uid: str, limit: int = 60) -> list[dict]:
    out = rows(db, "SELECT role, text, meta_json, created_at FROM fit_chat WHERE user_id=? ORDER BY id DESC LIMIT ?", (uid, limit))[::-1]
    for m in out:
        m["meta"] = json.loads(m.pop("meta_json") or "{}")
    return out
