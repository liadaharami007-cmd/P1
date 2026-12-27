"""MY FIT — חישובים. כל הערכה מסומנת כהערכה, עם טווח ורמת ביטחון. אין המצאת נתונים: מה שלא ידוע מוחזר כ-None עם הסבר."""
from __future__ import annotations

from datetime import datetime
from typing import Any

MACROS = ("kcal", "protein", "carbs", "fat")


def scale(per100: dict, grams: float) -> dict:
    """ערכים לכמות מתוך ערכים ל-100 גרם. 250 גרם של 123 קק"ל/100 = 307.5."""
    f = grams / 100.0
    return {k: round((per100.get(k) or 0) * f, 1) for k in MACROS}


def bmr_mifflin(weight: float | None, height_cm: float | None, age: float | None, sex: str) -> float | None:
    """BMR לפי Mifflin-St Jeor. בלי משקל/גובה/גיל — אין חישוב."""
    if not (weight and height_cm and age):
        return None
    return round(10 * weight + 6.25 * height_cm - 5 * age + (5 if sex == "male" else -161))


def _t(s: str | None) -> datetime | None:
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).replace(tzinfo=None)
    except ValueError:
        return None


def _overlap(a: dict, b: dict) -> float:
    """חלק החפיפה מתוך האימון הקצר מבין השניים (0–1)."""
    a0, a1, b0, b1 = _t(a.get("start")), _t(a.get("end")), _t(b.get("start")), _t(b.get("end"))
    if not (a0 and a1 and b0 and b1):
        return 0.0
    inter = (min(a1, b1) - max(a0, b0)).total_seconds()
    shorter = min((a1 - a0).total_seconds(), (b1 - b0).total_seconds()) or 1
    return max(0.0, inter / shorter)


def dedupe_workouts(items: list[dict], priority: list[str]) -> list[dict]:
    """אימונים מכמה מקורות (ידני / WHOOP / Apple). אימונים חופפים (≥50% מהקצר, או שעת התחלה בהפרש ≤20 דק') הם אותו אימון:
    נבחר מקור אחד לפי סדר העדיפות, והשאר מסומנים duplicate_of. כך אימון לא נספר פעמיים."""
    rank = {s: i for i, s in enumerate(priority)}
    out = [dict(x, duplicate_of=None) for x in items]
    out.sort(key=lambda x: rank.get(x["source"], 99))
    for i, a in enumerate(out):
        if a["duplicate_of"]:
            continue
        for b in out[i + 1:]:
            if b["duplicate_of"] or b["source"] == a["source"]:
                continue
            same = _overlap(a, b) >= 0.5
            if not (a.get("start") and b.get("start")):
                same = True  # אותו יום ואחד מהם בלי שעה (רישום ידני): מתייחסים כאותו אימון — עדיף לא לספור פעמיים
            elif not same:
                ta, tb = _t(a["start"]), _t(b["start"])
                same = bool(ta and tb and abs((ta - tb).total_seconds()) <= 1200)
            if same:
                b["duplicate_of"] = f"{a['source']}:{a.get('ref')}"
    return out


def strength_kcal(weight: float, minutes: float) -> float:
    """הוצאה נטו באימון כוח: MET 5.0 (Compendium, אימון התנגדות בינוני-גבוה) פחות המנוחה (MET 1) → 4 קק"ל/ק"ג/שעה."""
    return round(4.0 * weight * minutes / 60)


def day_energy(*, profile: dict, weight: float | None, intake_kcal: float, steps: float | None, active_kcal: float | None,
               workouts: list[dict]) -> dict[str, Any]:
    """פירוק ההוצאה היומית: BMR · NEAT · EAT · TEF · TDEE. מחזיר גם טווח ורמת ביטחון והסבר לכל רכיב."""
    bmr = bmr_mifflin(weight, profile.get("height_cm"), profile.get("age"), profile.get("sex", "male"))
    notes: list[str] = []
    counted = [w for w in workouts if not w.get("duplicate_of")]
    eat = 0.0
    eat_known = True
    for w in counted:
        if w.get("kcal") is not None:
            eat += w["kcal"]
        elif weight and w.get("minutes"):
            eat += strength_kcal(weight, w["minutes"])
            w["kcal_estimated"] = True
        else:
            eat_known = False
    # NEAT: מ-active_kcal (Apple/WHOOP) פחות האימונים — כדי לא לספור פעמיים; אחרת מצעדים; אחרת לא ידוע
    neat, neat_src = None, None
    if active_kcal is not None:
        neat, neat_src = max(0.0, active_kcal - eat), "קלוריות פעילות מהשעון פחות האימונים"
    elif steps is not None and weight:
        neat, neat_src = round(steps * 0.00045 * weight), f"{int(steps):,} צעדים × משקל (הערכה ±25%)"
    else:
        notes.append("אין נתוני צעדים או פעילות — הפעילות היומיומית לא ידועה, ולכן ההוצאה הכוללת היא טווח רחב")
    tef = round(intake_kcal * 0.10) if intake_kcal else 0
    if bmr is None:
        return {"bmr": None, "neat": neat, "eat": round(eat), "tef": tef, "tdee": None, "range": None, "confidence": "אין",
                "notes": ["חסר משקל, גובה או גיל לחישוב BMR"], "balance": None, "neat_source": neat_src}
    if neat is None:
        low, high = bmr * 1.1 + eat + tef, bmr * 1.45 + eat + tef  # מיושב עד פעיל קל, כשהפעילות לא ידועה
        mid = None
        conf = "נמוכה"
    else:
        mid = bmr + neat + eat + tef
        spread = 0.10 if active_kcal is not None else 0.15
        low, high = mid * (1 - spread), mid * (1 + spread)
        conf = "בינונית" if eat_known else "נמוכה"
    return {"bmr": bmr, "neat": None if neat is None else round(neat), "neat_source": neat_src, "eat": round(eat), "tef": tef,
            "tdee": None if mid is None else round(mid), "range": [round(low), round(high)], "confidence": conf, "notes": notes,
            "balance": None if mid is None else round(intake_kcal - mid),
            "balance_range": [round(intake_kcal - high), round(intake_kcal - low)]}


def e1rm(weight: float | None, reps: int | None) -> float | None:
    """כוח משוער לחזרה אחת (Epley) — להשוואה בין אימונים בלבד."""
    if not weight or not reps:
        return None
    return round(weight * (1 + reps / 30), 1)
