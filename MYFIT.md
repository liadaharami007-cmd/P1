# MY FIT — כושר, תזונה ומעקב אישי

נבנה בתוך P1 בכתובת **`/fit`** (אפליקציה נפרדת עם מסכים משלה; משתמשת בהתחברות, בבסיס הנתונים ובהצפנה של P1).

## ארכיטקטורה
```
iPhone (PWA: /fit, עברית RTL, 4 לשוניות) ── JSON + עוגיית התחברות ── FastAPI (P1)
  app/fit/store.py      טבלאות fit_* ב-SQLite, הכל לפי user_id (פרופיל, מזונות, ארוחות, אימונים, סטים, מדידות, פעילות, שיחות, טוקנים)
  app/fit/calc.py       ערכים לפי כמות · BMR (Mifflin-St Jeor) · NEAT/EAT/TEF/TDEE עם טווח וביטחון · מניעת כפילות אימונים בין מקורות
  app/fit/nutrition.py  זיהוי מזון בעברית חופשית · USDA FoodData Central · Open Food Facts (ברקוד) · מזונות שמורים · בלי ערכים מומצאים
  app/fit/service.py    יומן ארוחות, אימונים, התקדמות (כוח משוער), מדידות, סיכום יומי/שבועי/תקופתי, היסטוריה, ייצוא
  app/fit/health.py     Apple Health (ייבוא קובץ + קיצור דרך יומי עם טוקן) · WHOOP OAuth רשמי + סנכרון (v2)
  app/fit/coach.py      AI Coach: מנוע כללים על הנתונים האמיתיים; עם Gemini — כל שאלה, עם ההקשר המלא ובלי המצאות
  app/static/fit/       index.html · fit.js · fit.css · manifest · service worker (מעטפת + נתונים אחרונים בלי רשת) · אייקונים
```

## מה צריך ממך (וכמה זה עולה)
| חיבור | מה צריך | עלות |
|---|---|---|
| USDA (ערכים תזונתיים) | עובד עם המפתח הציבורי DEMO_KEY (30 חיפושים בשעה). מפתח אישי חינמי: api.data.gov/signup → משתנה `FDC_API_KEY` | חינם |
| Open Food Facts (ברקוד) | כלום | חינם |
| AI Coach מלא | `GEMINI_API_KEY` מ-aistudio.google.com | חינם (עם מגבלת שימוש) |
| WHOOP | developer.whoop.com → Create App → Redirect URI: `https://<הכתובת שלך>/api/fit/whoop/callback` → `P1_WHOOP_CLIENT_ID` + `P1_WHOOP_CLIENT_SECRET` | חינם |
| Apple Health ישיר (HealthKit) | לא אפשרי באפליקציית ווב. דורש אפליקציה מקורית + Apple Developer | 99$ לשנה — רק באישורך |
| שרת קבוע לשימוש יומיומי | Render / Railway / Fly.io, עם דיסק קבוע ל-SQLite | 0–7$ לחודש — רק באישורך |

## התקנה באייפון
1. פתחו את הכתובת `https://<השרת>/fit` ב-**Safari**.
2. כפתור השיתוף (ריבוע עם חץ למעלה) ← **הוספה למסך הבית** ← הוספה.
3. האייקון MY FIT יופיע במסך הבית ונפתח במסך מלא, בלי סרגל דפדפן. ההתחברות נשמרת.

## Apple Health — סנכרון יומי בקיצור דרך
חיבורים ← Apple Health ← הכתובת האישית. באפליקציית **קיצורים**: אוטומציה ← שעה ביום ← "מצא דגימות בריאות" (צעדים, אנרגיה פעילה, משקל של היום) ← "קבל תוכן של כתובת URL" (POST, JSON: `steps`, `active_kcal`, `weight`).

## בדיקות
`python -m pytest -q tests/test_fit.py` — 11 בדיקות: חישובים, זיהוי עברית, USDA/ברקוד (תשובות בפורמט אמיתי), יומן + עריכה + הפרדה בין משתמשים, יעדים רק באישור, אימונים והתקדמות, מניעת כפילויות, Apple (קובץ + קיצור דרך), WHOOP (OAuth + סנכרון), Coach.
