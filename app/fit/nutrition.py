"""MY FIT — זיהוי מזון בשפה טבעית וחיפוש ערכים תזונתיים ממקורות אמינים.

מקורות (לפי סדר): מזונות ששמרת בעבר → USDA FoodData Central (מאגר ממשלתי, SR Legacy / Foundation) → Open Food Facts לברקוד.
אין ערכים מומצאים: אם לא נמצא מקור — מוחזר "לא נמצא" ואפשר להזין ידנית מתווית המוצר.
"""
from __future__ import annotations

import os
import re
from typing import Any

import httpx

from ..db import Database
from .store import j, rows, uj

USDA_URL = "https://api.nal.usda.gov/fdc/v1/foods/search"
OFF_URL = "https://world.openfoodfacts.org/api/v2/product/{code}.json"

# מילון עברית → שאילתת USDA. needs_state = חייבים לדעת מבושל/יבש כי הערכים שונים פי 2–3.
FOODS: list[tuple[tuple[str, ...], str, bool]] = [
    (("אורז בסמטי", "בסמטי"), "rice white long-grain regular", True),
    (("אורז מלא",), "rice brown long-grain", True),
    (("אורז",), "rice white long-grain", True),
    (("חזה עוף", "חזה של עוף", "עוף"), "chicken breast meat only", True),
    (("פרגית", "ירך עוף"), "chicken thigh meat only", True),
    (("חזה הודו", "הודו"), "turkey breast meat only", True),
    (("בשר טחון", "בקר טחון"), "beef ground 85% lean", True),
    (("סטייק", "אנטריקוט"), "beef rib eye steak", True),
    (("סלמון",), "salmon atlantic", True),
    (("טונה",), "tuna light canned in water drained", False),
    (("ביצים", "ביצה"), "egg whole", True),
    (("חלבון ביצה",), "egg white raw", False),
    (("פסטה", "ספגטי"), "pasta", True),
    (("קוסקוס",), "couscous", True),
    (("קינואה",), "quinoa", True),
    (("שיבולת שועל", "קוואקר"), "oats regular and quick", True),
    (("תפוח אדמה", "תפוחי אדמה"), "potato flesh and skin", True),
    (("בטטה",), "sweet potato", True),
    (("עדשים",), "lentils", True),
    (("שעועית",), "beans kidney", True),
    (("לחם מלא",), "bread whole-wheat", False),
    (("לחם",), "bread white", False),
    (("פיתה",), "pita white", False),
    (("קוטג'", "קוטג"), "cottage cheese lowfat 2%", False),
    (("יוגורט יווני",), "yogurt greek plain nonfat", False),
    (("יוגורט",), "yogurt plain whole milk", False),
    (("חלב",), "milk 3.25% whole", False),
    (("גבינה צהובה",), "cheese gouda", False),
    (("גבינה לבנה",), "cheese cream", False),
    (("טחינה",), "tahini sesame butter", False),
    (("חומוס",), "hummus commercial", False),
    (("שמן זית",), "oil olive", False),
    (("חמאת בוטנים",), "peanut butter smooth", False),
    (("שקדים",), "almonds raw", False),
    (("אגוזי מלך",), "walnuts english", False),
    (("אבוקדו",), "avocado raw", False),
    (("בננה",), "banana raw", False),
    (("תפוח",), "apple raw with skin", False),
    (("תמרים",), "dates medjool", False),
    (("עגבנייה", "עגבניה"), "tomato red raw", False),
    (("מלפפון",), "cucumber with peel raw", False),
    (("ברוקולי",), "broccoli", True),
]
STATES = {
    "cooked": ("מבושל", "מבושלת", "מבושלים", "מבושלות", "מבושלה", "שלוק", "שלוקה"),
    "roasted": ("צלוי", "צלויה", "צלויים", "על האש", "בגריל", "גריל", "אפוי", "אפויה", "בתנור"),
    "fried": ("מטוגן", "מטוגנת", "מטוגנים", "בטיגון"),
    "raw": ("יבש", "יבשה", "לא מבושל", "לא מבושלת", "נא", "נאה", "טרי"),
}
STATE_EN = {"cooked": "cooked boiled", "roasted": "roasted", "fried": "fried", "raw": "raw dry"}
STATE_HE = {"cooked": "מבושל", "roasted": "צלוי / אפוי", "fried": "מטוגן", "raw": "יבש / לא מבושל"}
UNITS = {"גרם": 1, "גר": 1, "ג'": 1, "ג": 1, "g": 1, "gr": 1, "קילו": 1000, 'ק"ג': 1000, "קג": 1000, "מ\"ל": 1, "מל": 1}
NUM = r"(\d+(?:[.,]\d+)?)"


def _state(text: str) -> str | None:
    for st, words in sorted(STATES.items(), key=lambda kv: -max(len(w) for w in kv[1])):
        if any(w in text for w in sorted(words, key=len, reverse=True)):
            return st
    return None


def _food(text: str) -> tuple[str | None, str | None, bool]:
    best = None
    for names, query, needs in FOODS:
        for n in names:
            if n in text and (best is None or len(n) > len(best[0])):
                best = (n, query, needs)
    return (best[0], best[1], best[2]) if best else (None, None, False)


def parse(text: str) -> list[dict]:
    """"אכלתי 250 גרם אורז בסמטי מבושל ו-200 גרם חזה עוף" → שני פריטים עם כמות, מזון ומצב הכנה.
    פריט שחסר בו פרט מהותי מקבל שאלה (ask) במקום ניחוש."""
    t = re.sub(r"^(אכלתי|שתיתי|היום|בבוקר|בצהריים|בערב)\s+", "", text.strip())
    parts = [p.strip(" ,.") for p in re.split(r"\s+ו-?(?=\d)|,|\+|\s+וגם\s+", t) if p.strip(" ,.")]
    out = []
    for p in parts:
        m = re.match(rf"^{NUM}\s*({'|'.join(map(re.escape, sorted(UNITS, key=len, reverse=True)))})?\s*(.*)$", p)
        grams, rest, ask = None, p, []
        if m:
            qty = float(m.group(1).replace(",", "."))
            unit = m.group(2)
            rest = m.group(3).strip()
            if unit:
                grams = qty * UNITS[unit]
            else:
                ask.append(f"כמה גרם זה {qty:g} {rest}? (אפשר לשקול או לבדוק על האריזה)")
        else:
            ask.append("מה הכמות בגרמים?")
        rest = re.sub(r"^(של|גרם)\s+", "", rest)
        he, query, needs = _food(rest)
        state = _state(rest)
        if needs and not state:
            ask.append(f"ה{he or 'מזון'} מבושל, צלוי, מטוגן או יבש? הערכים שונים מאוד")
        out.append({"text": p, "name": rest or p, "match": he, "query": query, "grams": grams, "state": state,
                    "state_he": STATE_HE.get(state or ""), "ask": ask})
    return out


def _num(n: dict, ids: tuple[int, ...], nums: tuple[str, ...]) -> float | None:
    if n.get("nutrientId") in ids or str(n.get("nutrientNumber")) in nums:
        v = n.get("value")
        return float(v) if v is not None else None
    return None


def _per100_usda(food: dict) -> dict | None:
    kcal = prot = carb = fat = None
    for n in food.get("foodNutrients", []):
        kcal = kcal if kcal is not None else _num(n, (1008, 2047, 2048), ("208", "957", "958"))
        prot = prot if prot is not None else _num(n, (1003,), ("203",))
        carb = carb if carb is not None else _num(n, (1005,), ("205",))
        fat = fat if fat is not None else _num(n, (1004,), ("204",))
    if kcal is None or prot is None:
        return None
    return {"kcal": round(kcal, 1), "protein": round(prot, 1), "carbs": round(carb or 0, 1), "fat": round(fat or 0, 1)}


def usda_key() -> str:
    return os.environ.get("FDC_API_KEY") or "DEMO_KEY"  # DEMO_KEY = מפתח ציבורי רשמי של api.data.gov (מוגבל ל-30 חיפושים בשעה)


def usda_search(query: str, state: str | None, transport: httpx.BaseTransport | None = None) -> dict:
    q = f"{query} {STATE_EN.get(state or '', '')}".strip()
    try:
        with httpx.Client(timeout=12, transport=transport) as c:
            # המפתח נשלח בכותרת X-Api-Key (נתמך ע"י api.data.gov). כשמפתח אישי שמור בסביבה, ה-proxy מחליף אותו — המפתח לא נמצא בקוד.
            r = c.get(USDA_URL, headers={"X-Api-Key": usda_key()}, params={"query": q, "pageSize": 8, "dataType": "Foundation,SR Legacy"})
        if r.status_code == 429:
            return {"ok": False, "error": "הגעת למגבלת החיפושים של USDA לשעה (מפתח ציבורי). מפתח חינמי אישי מסיר את המגבלה", "options": []}
        r.raise_for_status()
    except httpx.HTTPError as e:
        return {"ok": False, "error": "מאגר הערכים (USDA) לא זמין כרגע — אפשר להזין מהתווית", "options": [], "detail": type(e).__name__}
    core = [w for w in query.lower().replace(",", " ").split() if len(w) > 2][:1]  # המילה העיקרית (למשל rice) חייבת להופיע בתוצאה
    opts = []
    for f in r.json().get("foods", []):
        if core and not all(c in (f.get("description") or "").lower() for c in core):
            continue
        p = _per100_usda(f)
        if p:
            opts.append({"name": f.get("description", "").title(), "per100": p, "source": "USDA FoodData Central",
                         "source_ref": f"fdc:{f.get('fdcId')}", "data_type": f.get("dataType")})
    if not opts and state:  # אין התאמה עם מילת ההכנה — חיפוש שני בלי מילת ההכנה (התוצאות עדיין מסוננות לפי המזון)
        return usda_search(query, None, transport)
    # עדיפות לתוצאה שתואמת את מצב ההכנה שביקשת
    if state:
        words = {"cooked": ("cooked", "boiled"), "roasted": ("roasted", "grilled", "baked"), "fried": ("fried",), "raw": ("raw", "dry", "uncooked")}[state]
        opts.sort(key=lambda o: 0 if any(w in o["name"].lower() for w in words) else 1)
    return {"ok": True, "query": q, "options": opts[:5]}


def saved_matches(db: Database, uid: str, name: str, state: str | None) -> list[dict]:
    out = []
    for f in rows(db, "SELECT * FROM fit_foods WHERE user_id=? ORDER BY favorite DESC, uses DESC LIMIT 200", (uid,)):
        if f["name"] in name or name in f["name"]:
            if state and f["state"] and f["state"] != state:
                continue
            out.append({"name": f["name"], "per100": uj(f["per100_json"]), "source": f["source"], "source_ref": f["source_ref"],
                        "saved_id": f["id"], "state": f["state"]})
    return out[:3]


def lookup(db: Database, uid: str, item: dict, transport: httpx.BaseTransport | None = None) -> dict:
    """ערכים לפריט אחד: קודם מזונות שמורים, אחר כך USDA. מחזיר אפשרויות; הראשונה נבחרת כברירת מחדל."""
    saved = saved_matches(db, uid, item.get("match") or item["name"], item.get("state"))
    res: dict[str, Any] = {"options": list(saved), "error": None}
    if item.get("query"):
        u = usda_search(item["query"], item.get("state"), transport)
        res["options"] += u["options"]
        if not u["ok"]:
            res["error"] = u["error"]
    elif not saved:
        res["error"] = "המזון לא מוכר למילון — אפשר לחפש באנגלית או להזין ערכים מהתווית"
    return res


def search_text(query: str, transport: httpx.BaseTransport | None = None) -> dict:
    """חיפוש חופשי (לרוב באנגלית) מול USDA."""
    he, q, _ = _food(query)
    return usda_search(q or query, _state(query), transport)


def barcode(code: str, transport: httpx.BaseTransport | None = None) -> dict:
    if not re.fullmatch(r"\d{6,14}", code or ""):
        return {"ok": False, "error": "ברקוד צריך להיות 6–14 ספרות"}
    try:
        with httpx.Client(timeout=12, transport=transport, headers={"User-Agent": "MYFIT/1.0"}) as c:
            r = c.get(OFF_URL.format(code=code), params={"fields": "product_name,brands,nutriments"})
        r.raise_for_status()
    except httpx.HTTPError as e:
        return {"ok": False, "error": "מאגר הברקודים לא זמין כרגע — אפשר להזין מהתווית", "detail": type(e).__name__}
    d = r.json()
    p = d.get("product") or {}
    n = p.get("nutriments") or {}
    kcal = n.get("energy-kcal_100g")
    if d.get("status") != 1 or kcal is None:
        return {"ok": False, "error": "המוצר לא נמצא במאגר או שאין לו ערכים ל-100 גרם — אפשר להזין מהתווית"}
    return {"ok": True, "option": {"name": p.get("product_name") or code, "brand": p.get("brands"),
            "per100": {"kcal": float(kcal), "protein": float(n.get("proteins_100g") or 0), "carbs": float(n.get("carbohydrates_100g") or 0),
                       "fat": float(n.get("fat_100g") or 0)}, "source": "Open Food Facts (תווית יצרן)", "source_ref": f"off:{code}"}}


def remember(db: Database, uid: str, name: str, state: str | None, per100: dict, source: str, source_ref: str | None, brand: str | None = None) -> None:
    """שומר מזון לשימוש חוזר (או מעלה את מונה השימוש)."""
    from .store import exe, now, one
    ex = one(db, "SELECT id FROM fit_foods WHERE user_id=? AND name=? AND IFNULL(state,'')=IFNULL(?,'') AND IFNULL(source_ref,'')=IFNULL(?,'')",
             (uid, name, state, source_ref))
    if ex:
        exe(db, "UPDATE fit_foods SET uses=uses+1 WHERE id=?", (ex["id"],))
    else:
        exe(db, "INSERT INTO fit_foods (user_id, name, brand, state, per100_json, source, source_ref, uses, created_at) VALUES (?,?,?,?,?,?,?,1,?)",
            (uid, name, brand, state, j(per100), source, source_ref, now()))
