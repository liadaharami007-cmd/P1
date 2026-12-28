"""MY FIT — בדיקות לתהליכים המרכזיים: חישובים, תזונה, יומן, אימונים, מניעת כפילויות, חיבורים (WHOOP / Apple) ו-Coach.
שירותים חיצוניים (USDA, Open Food Facts, WHOOP) מוחלפים כאן בתשובות בפורמט האמיתי שלהם — רק בתוך הבדיקות."""
import io
import json
import zipfile
from datetime import date

import httpx

from app.fit import calc, health, nutrition
from .conftest import register

TODAY = date.today().isoformat()


def _login(make_client, email="fit@me.co"):
    c = make_client()
    register(c, email, name="ליעד")
    return c


def test_scale_and_bmr():
    v = calc.scale({"kcal": 123, "protein": 2, "carbs": 23, "fat": 0.4}, 250)
    assert v == {"kcal": 307.5, "protein": 5.0, "carbs": 57.5, "fat": 1.0}
    assert calc.bmr_mifflin(111.5, 171, 18, "male") == round(10 * 111.5 + 6.25 * 171 - 5 * 18 + 5)
    assert calc.bmr_mifflin(None, 171, 18, "male") is None  # בלי משקל — אין חישוב


def test_parse_hebrew_meal_and_asks_when_missing():
    items = nutrition.parse("אכלתי 250 גרם אורז בסמטי מבושל ו-200 גרם חזה עוף")
    assert len(items) == 2
    rice, chicken = items
    assert rice["grams"] == 250 and rice["match"] == "אורז בסמטי" and rice["state"] == "cooked" and not rice["ask"]
    assert chicken["grams"] == 200 and chicken["match"] == "חזה עוף" and chicken["state"] is None and chicken["ask"]  # שואל ולא מנחש
    assert nutrition.parse("2 ביצים")[0]["ask"]  # בלי גרם — שאלה
    assert nutrition.parse("150 גרם עוף צלוי")[0]["state"] == "roasted"
    assert nutrition.parse("80 גרם אורז יבש")[0]["state"] == "raw"


def test_usda_values_and_no_invention():
    usda = {"foods": [
        {"fdcId": 1, "description": "RICE, WHITE, LONG-GRAIN, RAW", "dataType": "SR Legacy", "foodNutrients": [
            {"nutrientId": 1008, "nutrientNumber": "208", "value": 365}, {"nutrientId": 1003, "value": 7.1}, {"nutrientId": 1005, "value": 80}, {"nutrientId": 1004, "value": 0.7}]},
        {"fdcId": 2, "description": "RICE, WHITE, LONG-GRAIN, COOKED", "dataType": "SR Legacy", "foodNutrients": [
            {"nutrientId": 1008, "value": 130}, {"nutrientId": 1003, "value": 2.7}, {"nutrientId": 1005, "value": 28.2}, {"nutrientId": 1004, "value": 0.3}]},
        {"fdcId": 3, "description": "NO ENERGY DATA", "foodNutrients": [{"nutrientId": 1003, "value": 3}]}]}
    seen = {}

    def handler(req):
        seen["q"] = req.url.params["query"]
        return httpx.Response(200, json=usda)

    r = nutrition.usda_search("rice white long-grain", "cooked", httpx.MockTransport(handler))
    assert r["ok"] and "cooked" in seen["q"]
    assert r["options"][0]["name"].lower().endswith("cooked") and r["options"][0]["per100"]["kcal"] == 130  # מבושל קודם
    assert all(o["source_ref"] != "fdc:3" for o in r["options"])  # פריט בלי קלוריות לא מוצג
    down = nutrition.usda_search("rice", None, httpx.MockTransport(lambda req: httpx.Response(503)))
    assert not down["ok"] and down["options"] == []  # לא זמין → אין ערכים מומצאים


def test_barcode_open_food_facts():
    ok = {"status": 1, "product": {"product_name": "יוגורט", "brands": "X", "nutriments": {"energy-kcal_100g": 60, "proteins_100g": 10, "carbohydrates_100g": 4, "fat_100g": 0}}}
    r = nutrition.barcode("7290000000001", httpx.MockTransport(lambda req: httpx.Response(200, json=ok)))
    assert r["ok"] and r["option"]["per100"]["protein"] == 10 and r["option"]["source"].startswith("Open Food Facts")
    assert not nutrition.barcode("12", None)["ok"]
    missing = nutrition.barcode("7290000000002", httpx.MockTransport(lambda req: httpx.Response(200, json={"status": 0})))
    assert not missing["ok"]


def test_profile_meals_day_summary_and_isolation(make_client):
    c = _login(make_client)
    me = c.get("/api/fit/me").json()
    assert me["profile"]["targets"] == {"kcal_min": 2450, "kcal_max": 2500, "protein": 180, "carbs": 260, "fat": 80}
    assert me["profile"]["height_cm"] == 171 and me["profile"]["age"] == 18
    m = c.get("/api/fit/measures").json()["measures"]
    assert m[0]["weight"] == 111.5 and m[0]["belly"] == 117 and m[0]["arm_l"] == 44 and m[0]["leg_l"] == 75
    meal = c.post("/api/fit/meals", json={"items": [
        {"name": "אורז בסמטי מבושל", "grams": 250, "state": "cooked", "per100": {"kcal": 123, "protein": 2, "carbs": 23, "fat": 0.4}, "source": "USDA FoodData Central", "source_ref": "fdc:2"},
        {"name": "חזה עוף צלוי", "grams": 200, "state": "roasted", "per100": {"kcal": 165, "protein": 31, "carbs": 0, "fat": 3.6}, "source": "USDA FoodData Central"}]}).json()
    assert meal["total"]["kcal"] == round(307.5 + 330, 1) and meal["total"]["protein"] == 67.0
    d = c.get("/api/fit/day").json()
    assert d["intake"]["kcal"] == 637.5 and d["remaining"]["protein"] == 113.0
    assert d["targets"]["kcal_min"] == 2450  # אימון / אכילה לא משנים יעד
    assert d["energy"]["bmr"] and d["energy"]["tef"] == round(637.5 * 0.1)
    # עריכה ומחיקה
    item = meal["items"][1]["id"]
    assert c.patch(f"/api/fit/items/{item}", json={"grams": 100}).json()["ok"]
    assert c.get("/api/fit/day").json()["intake"]["protein"] == 36.0
    # מזון נשמר לשימוש חוזר
    assert any(f["name"] == "חזה עוף צלוי" for f in c.get("/api/fit/foods").json()["foods"])
    # ערכים לא סבירים נדחים
    bad = c.post("/api/fit/meals", json={"items": [{"name": "x", "grams": 100, "per100": {"kcal": 5000, "protein": 1}}]})
    assert bad.status_code == 422
    # הפרדה בין משתמשים
    c2 = _login(make_client, "other@me.co")
    assert c2.get("/api/fit/day").json()["intake"]["kcal"] == 0
    assert c2.delete(f"/api/fit/meals/{meal['id']}").status_code == 404
    # ייצוא
    exp = c.get("/api/fit/export.json").json()
    assert len(exp["meals"]) == 1 and exp["profile"]["targets"]["protein"] == 180
    assert "חזה עוף צלוי" in c.get("/api/fit/export/meals.csv").text


def test_targets_change_only_by_user(make_client):
    c = _login(make_client)
    assert c.put("/api/fit/profile", json={"targets": {"kcal_min": 2600, "kcal_max": 2500}}).status_code == 422
    p = c.put("/api/fit/profile", json={"targets": {"protein": 185}}).json()
    assert p["targets"]["protein"] == 185 and p["targets"]["kcal_min"] == 2450


def test_workouts_compare_progress_and_persist(make_client):
    c = _login(make_client)
    c.post("/api/fit/workouts", json={"title": "חזה", "day": "2026-01-01", "sets": [{"exercise": "לחיצת חזה", "weight": 40, "reps": 10}]})
    w = c.post("/api/fit/workouts", json={"title": "חזה", "day": "2026-01-04", "sets": [{"exercise": "לחיצת חזה", "weight": 42.5, "reps": 10}]}).json()
    cmp = w["compare"][0]
    assert cmp["improved"] and cmp["previous"]["weight"] == 40 and cmp["current"]["weight"] == 42.5
    prog = c.get("/api/fit/progress").json()["exercises"][0]
    assert prog["exercise"] == "לחיצת חזה" and prog["trend"] == "משתפר" and prog["pr"]["weight"] == 42.5
    assert c.put(f"/api/fit/workouts/{w['id']}", json={"notes": "הרגשתי טוב"}).json()["notes"] == "הרגשתי טוב"
    assert len(c.get("/api/fit/workouts").json()["workouts"]) == 2
    assert c.delete(f"/api/fit/workouts/{w['id']}").json()["ok"]


def test_no_double_count_between_sources():
    ws = [{"source": "manual", "ref": 1, "start": "2026-01-01T18:00", "end": "2026-01-01T19:00", "minutes": 60, "kcal": None},
          {"source": "apple", "ref": "a", "start": "2026-01-01T18:05:00", "end": "2026-01-01T19:02:00", "minutes": 57, "kcal": 300},
          {"source": "whoop", "ref": "w", "start": "2026-01-01T18:02:00", "end": "2026-01-01T19:01:00", "minutes": 59, "kcal": 320},
          {"source": "apple", "ref": "b", "start": "2026-01-01T07:00:00", "end": "2026-01-01T07:30:00", "minutes": 30, "kcal": 120}]
    out = calc.dedupe_workouts(ws, ["whoop", "apple", "manual"])
    counted = [w for w in out if not w["duplicate_of"]]
    assert {w["ref"] for w in counted} == {"w", "b"}  # אותו אימון בשלושה מקורות נספר פעם אחת (WHOOP), ההליכה בבוקר נפרדת
    e = calc.day_energy(profile={"height_cm": 171, "age": 18, "sex": "male"}, weight=111.5, intake_kcal=2000, steps=None, active_kcal=600, workouts=out)
    assert e["eat"] == 440 and e["neat"] == 160  # הפעילות מהשעון פחות האימונים — לא כפול
    assert e["tdee"] == e["bmr"] + 160 + 440 + 200 and e["range"][0] < e["tdee"] < e["range"][1]
    none = calc.day_energy(profile={"height_cm": 171, "age": 18, "sex": "male"}, weight=111.5, intake_kcal=0, steps=None, active_kcal=None, workouts=[])
    assert none["tdee"] is None and none["range"] and none["confidence"] == "נמוכה"  # בלי נתוני פעילות — טווח, לא מספר מומצא


def test_apple_export_and_shortcut(make_client):
    c = _login(make_client)
    xml = f"""<?xml version="1.0"?><HealthData>
<Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" startDate="{TODAY} 09:00:00 +0200" value="5000"/>
<Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" startDate="{TODAY} 15:00:00 +0200" value="3000"/>
<Record type="HKQuantityTypeIdentifierStepCount" sourceName="Watch" unit="count" startDate="{TODAY} 09:00:00 +0200" value="7500"/>
<Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Scale" unit="kg" startDate="{TODAY} 07:00:00 +0200" value="110.9"/>
<Workout workoutActivityType="HKWorkoutActivityTypeTraditionalStrengthTraining" startDate="{TODAY} 18:00:00 +0200" endDate="{TODAY} 19:00:00 +0200" sourceName="Watch">
  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" sum="310" unit="kcal"/></Workout></HealthData>"""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("apple_health_export/export.xml", xml)
    r = c.post("/api/fit/apple/import", content=buf.getvalue()).json()
    assert r["ok"] and r["workouts"] == 1 and r["weights"] == 1
    d = c.get("/api/fit/day").json()
    assert d["activity"]["steps"]["value"] == 8000  # המקור עם הסכום הגבוה (אייפון 8000 > שעון 7500), לא סכום של שניהם
    assert d["weight"] == 111.5 and "מדידה" in d["weight_source"]  # באותו יום: מדידה ידנית קודמת ל-Apple (סדר עדיפות)
    assert any(a["kind"] == "weight" and a["value"] == 110.9 for a in c.get(f"/api/fit/history?day={TODAY}").json()["activity"])
    assert c.post("/api/fit/apple/import", content=b"not xml").status_code == 422
    # קיצור דרך: טוקן אישי, בלי עוגייה
    url = c.get("/api/fit/sources").json()["ingest_url"]
    tok = url.rsplit("/", 1)[1]
    anon = make_client()
    assert anon.post(f"/api/fit/ingest/{tok}", json={"steps": 9100, "active_kcal": 500}).json()["saved"] == ["steps", "active_kcal"]
    assert anon.post("/api/fit/ingest/wrong-token-1234567890", json={"steps": 1}).status_code == 404
    assert c.get("/api/fit/day").json()["activity"]["steps"]["value"] == 9100


def test_whoop_oauth_and_sync(make_client, monkeypatch):
    c = _login(make_client)
    assert c.get("/api/fit/sources").json()["whoop"]["status"] == "not_configured"  # לא מציג "מחובר" כשאין חיבור
    monkeypatch.setenv("P1_WHOOP_CLIENT_ID", "cid")
    monkeypatch.setenv("P1_WHOOP_CLIENT_SECRET", "sec")
    assert c.get("/api/fit/sources").json()["whoop"]["status"] == "not_connected"
    loc = c.get("/api/fit/whoop/connect", follow_redirects=False).headers["location"]
    assert loc.startswith(health.WHOOP_AUTH) and "read%3Arecovery" in loc
    state = loc.split("state=")[1]
    tday = f"{TODAY}T18:00:00.000Z"

    def handler(req):
        p = req.url.path
        if p.endswith("/oauth2/token"):
            return httpx.Response(200, json={"access_token": "A", "refresh_token": "R", "expires_in": 3600})
        if p.endswith("/v2/activity/workout"):
            return httpx.Response(200, json={"records": [{"id": "w1", "start": tday, "end": f"{TODAY}T19:00:00.000Z", "timezone_offset": "+00:00", "sport_name": "weightlifting",
                                                          "score": {"kilojoule": 1255.2, "average_heart_rate": 128, "strain": 11.2}}]})
        if p.endswith("/v2/cycle"):
            return httpx.Response(200, json={"records": [{"id": 9, "start": f"{TODAY}T04:00:00.000Z", "timezone_offset": "+00:00", "score": {"kilojoule": 12552, "strain": 12.4}}]})
        if p.endswith("/v2/recovery"):
            return httpx.Response(200, json={"records": [{"cycle_id": 9, "created_at": tday, "score": {"recovery_score": 71, "resting_heart_rate": 58}}]})
        if p.endswith("/v2/activity/sleep"):
            return httpx.Response(200, json={"records": [{"id": "s1", "end": tday, "timezone_offset": "+00:00", "score": {"stage_summary": {
                "total_light_sleep_time_milli": 3.6e6 * 4, "total_slow_wave_sleep_time_milli": 3.6e6 * 1.5, "total_rem_sleep_time_milli": 3.6e6 * 1.5}}}]})
        return httpx.Response(404)

    db = c.app.state.db if hasattr(c.app.state, "db") else None
    from app.fit import routes as R  # noqa: F401
    t = httpx.MockTransport(handler)
    real_client = httpx.Client
    monkeypatch.setattr(health.httpx, "Client", lambda *a, **k: real_client(*a, **{**k, "transport": t}))
    r = c.get(f"/api/fit/whoop/callback?code=abc&state={state}", follow_redirects=False)
    assert r.status_code == 302 and "whoop=ok" in r.headers["location"]
    st = c.get("/api/fit/sources").json()["whoop"]
    assert st["status"] == "connected" and st["counts"]["workouts"] == 1 and st["last_sync"]
    d = c.get("/api/fit/day").json()
    assert d["activity"]["recovery"]["value"] == 71 and d["activity"]["sleep"]["value"] == 7.0
    ww = [w for w in d["activity"]["workouts"] if w["source"] == "whoop"]
    assert ww and ww[0]["kcal"] == 300  # 1255.2 kJ / 4.184
    # קוד שכבר שומש / state לא קיים — נדחה
    assert "whoop=failed" in c.get(f"/api/fit/whoop/callback?code=abc&state={state}", follow_redirects=False).headers["location"]
    assert c.delete("/api/fit/whoop").json()["ok"] and c.get("/api/fit/sources").json()["whoop"]["status"] == "not_connected"
    assert db is None or db


def test_coach_uses_real_data(make_client):
    c = _login(make_client)
    c.post("/api/fit/meals", json={"items": [{"name": "קוטג'", "grams": 250, "per100": {"kcal": 90, "protein": 11, "carbs": 3.4, "fat": 2.5}}]})
    a = c.post("/api/fit/coach", json={"q": "כמה חלבון חסר לי?"}).json()
    assert "28" in a["answer"] and "152" in a["answer"] and a["engine"] == "rules"  # 250 ג' קוטג' = 27.5 ג' חלבון
    e = c.post("/api/fit/coach", json={"q": "כמה קלוריות הוצאתי היום?"}).json()
    assert "טווח" in e["answer"] or "כ-" in e["answer"]
    s = c.post("/api/fit/coach", json={"q": "איך ישנתי?"}).json()
    assert "אין לי נתוני שינה" in s["answer"]  # בלי WHOOP — לא ממציא
    food = c.post("/api/fit/coach", json={"q": "מה כדאי לי לאכול עכשיו?"}).json()
    assert "קוטג'" in food["answer"]  # מציע מזון שאתה באמת אוכל ועשיר בחלבון
    assert len(c.get("/api/fit/coach").json()["messages"]) == 8  # ההיסטוריה נשמרת


def test_manual_activity_series_and_last_performance(make_client):
    c = _login(make_client, "act@me.co")
    assert c.post("/api/fit/activity", json={"kind": "recovery", "value": 72}).status_code == 200
    assert c.post("/api/fit/activity", json={"kind": "sleep", "value": 7.2}).status_code == 200
    assert c.post("/api/fit/activity", json={"kind": "recovery", "value": 140}).status_code == 422  # מעבר לטווח
    assert c.post("/api/fit/activity", json={"kind": "bogus", "value": 1}).status_code == 422
    a = c.get(f"/api/fit/day?day={TODAY}").json()["activity"]
    assert a["recovery"]["value"] == 72 and a["recovery"]["source"] == "manual"
    pts = c.get("/api/fit/series?kind=recovery&days=30").json()["points"]
    assert [(p["d"], p["v"]) for p in pts] == [(TODAY, 72)]
    assert c.post("/api/fit/activity", json={"kind": "recovery", "value": None}).status_code == 200  # ערך ריק = מחיקה
    assert not c.get(f"/api/fit/day?day={TODAY}").json()["activity"].get("recovery")
    w = c.post("/api/fit/workouts", json={"title": "חזה", "day": TODAY, "sets": [{"exercise": "לחיצת חזה", "weight": 40, "reps": 10}]}).json()
    last = c.get("/api/fit/workouts").json()["last"]
    assert last["לחיצת חזה"]["sets"][0]["weight"] == 40
    assert "לחיצת חזה" not in c.get(f"/api/fit/workouts?exclude={w['id']}").json()["last"]  # בעריכה לא משווים לעצמו
