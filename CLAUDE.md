# CLAUDE.md — P1 AI

הקובץ הזה נקרא אוטומטית בכל שיחה חדשה עם Claude Code. הוא מסכם את החזון, הארכיטקטורה, כללי העבודה והסטטוס.

## החזון
P1 AI היא **פלטפורמת SaaS ל-Commerce Intelligence**: בעל חנות מוסיף אתר → סוכני דפדפן אמיתיים בודקים אותו →
ממצאים אמיתיים מסודרים לפי עדיפות → **Fix Studio** מראה פתרון מוחשי עם תצוגה מקדימה ו-Before/After → מעקב חודשי (Smart Monitor).
יעד: מוצר שאפשר להציג לבוס/משקיעים ולמכור כמנוי חודשי. עובדים כ-CTO + צוות (Full-Stack, AI Architect, Product Designer, CRO, QA).

## כללי עבודה (חובה)
1. **רק מאגר P1.** אסור לגעת ב-EYES STUDIO או במאגר אחר. לא יוצרים פרויקט נוסף. לא מוחקים יכולות או מידע קיימים.
2. **אין הדמיות ואין נתוני דמו שמתחזים לאמת.** כפתור שלא עובד לא נבנה. יכולת לא מחוברת מוצגת "לא מחוברת" + מה חסר.
   חנות הדמו (`/demo-store/`) מסומנת "דמו" בכל מקום — אבל הבדיקה שרצה עליה אמיתית.
3. **הפרדת מקורות מידע — חובה.** `findings.source`: `measured` (נמדד בדפדפן / ע"י סוכן) · `simulation` · `store_data` (עתידי) · `ai`.
   **הציון רק מ-`measured`.** אסור להמציא אחוזי המרה/נטישה/שיפור — השפעה = high/medium/low.
4. **לא קוראים לדבר "AI" אם אין בו מודל.** סוכני הלקוח היום = `engine: rules` ומוצגים כ"מבוססי כללים". תבניות Fix Studio = `templates`.
   בלי מנוע מודל זמין: `ai_status=not_configured`. (Claude מדומה קיים רק בתוך `tests/`.)
5. **אין להוציא כסף** על API / שרתים בלי אישור. קודם חינמי וקוד פתוח.
6. **עברית פשוטה למשתמש** (מתחיל בפיתוח). ממשק he/en.
7. **מריצים ובודקים בפועל לפני "עובד"**: `pytest` + `npm run typecheck` + שרת + מעבר בדפדפן (מחשב + iPhone).
8. **commits מסודרים** ודחיפה לענף `claude/p1-ai-initial-setup-2jx3ei` בסוף כל שלב.
9. **פעולה שדורשת הרשאות / תשלום / שינוי חיצוני — רק באישור המשתמש.** סודות רק ב-`.env` / משתני סביבה.
10. **בטיחות:** הסוכנים לא ממלאים פרטים, לא משלמים, לא מזמינים (עוצרים בקופה). Fix Studio **לעולם לא משנה את האתר** — רק עותק בזיכרון של הדפדפן שלנו.
    בדיקה דורשת אישור בעלות/הרשאה. HostGuard חוסם כתובות פנימיות (SSRF) בכל בקשה, כולל הפניות. חריג יחיד: חנות הדמו של השרת עצמו.

## ארכיטקטורה
```
SPA (vanilla ES modules + JSDoc/TypeScript check, i18n he/en, RTL/LTR) ── JSON + SSE + session cookie
FastAPI (app/main.py): request-id, JSON logs, CSRF origin check, CSP, auth על כל endpoint, סינון לפי account_id
  saas/          auth (scrypt, sessions, rate limit) · plans (מכסות + תדירויות מעקב) · billing (ממשק — לא מחובר)
  audit/         leads.py       ערוצי פנייה: טפסים, WhatsApp (פורמט מספר), tel — מחשב/iPhone/צור קשר. לא שולח טפסים
                 collector.py   ליבת המסלול: בית → אמון → קישורים → מוצר → סל → עגלה → קופה (עצירה) → חיפוש → iPhone
                 rules.py       עובדות + תוצאות סוכנים → ממצאים measured (כולל Conversion Intelligence) · RULE_CATEGORY
                 priority.py    סדר עדיפות שקוף: חומרה × השפעה ÷ מאמץ
                 scoring.py · compare.py · personas.py (סימולציה מבוססת כללים — legacy, נשמר)
                 runner.py      תור מתמיד ב-DB + worker + שלבים: ליבה → 5 סוכנים → finalize → התראות → AI. עצירה/חידוש.
  agents/        base.py (AgentContext: יומן, צילום, retry, סגירת חלונות קופצים, עצירה, Brain interface) ·
                 customers.py (trust / fast_buyer / price / confused / mobile_ad) · orchestrator.py (דפדפן אחד, 2 במקביל)
  fixstudio/     catalog.py (מחוללי תיקון לכל rule_id: copy/structure/design/code/preview ops; יתרונות אמיתיים מהעמוד; [להשלמה] במקום המצאה)
                 sandbox.py (Chromium: טוען עמוד אמיתי → מסמן בעיה → מחיל ops על DOM מבודד → צילום לפני/אחרי) · service.py
  business/      Business OS: store.py (פרופיל/פעולות/יומן, מסונן לפי account) · brain.py (שדות פרופיל + אימות) ·
                 ceo.py (בריאות לפי תחום — ציון כולל רק עם ≥3 תחומים מדודים · תוכנית + top3 · הוכחת ערך · ציר זמן · דוח שבועי · ai_brief) ·
                 missions.py (P1 CEO: כוונה → שאלות שחסרות → תוכנית עם סטטוס יכולת לכל צעד · "מה עושים היום") ·
                 agency.py (Agency Mode + 15 לקוחות דמו ב-/demo-clients/<slug>/, לא נספרים במכסה) ·
                 registry.py (מקור אמת: 6 מחלקות + סטטוס יכולות · חיבורים connected/not_configured/not_built) ·
                 studio.py (סוכני מחלקות על מנוע מודל בלבד: שיווק/מודעות/תוכן/וידאו/שירות/ייעוץ + לידים) ·
                 autopilot.py (בקשה אחת → מתכנן (Gemini / כללים) → סוכנים ברצף עם handoff; בדיקה/פרסום/שליחה → אישור) ·
                 pages.py (בונה דפי נחיתה: מפרט JSON → HTML בלי סקריפטים · עריכה בשיחה · גרסאות · פרסום באישור ב-/p/<id>/ · טופס → ליד) ·
                 video.py (תסריט → סצנות HTML → פריימים ב-Chromium → MP4 ע"י ffmpeg; בלי קריינות) ·
                 actions.py (Approval Center: run_audit / verify_fix / enable_monitor / fix_package — אף אחד לא משנה אתר חי) · routes.py
  integrations/accounts.py  חיבורים לכל לקוח: כספת מוצפנת (Fernet, P1_SECRET_KEY) · WordPress/WooCommerce/Shopify/WhatsApp/GA4 · בדיקה חיה · סוד לא חוזר ל-API ·
                 embed.js + /api/collect/<key> = קליטת טפסים מכל אתר ל-CRM (בלי סיסמאות/אשראי; CSRF פתוח רק לנתיב הזה ול-webhooks)
  integrations/google.py      GA4: OAuth רשמי (analytics.readonly) לכל לקוח · דורש פעם אחת P1_GOOGLE_CLIENT_ID/SECRET
  integrations/connectors.py  רשמיים בלבד: WhatsApp Cloud API (webhook חתום → ליד · שליחה רק באישור) · Shopify Admin (קריאה) ·
                 WordPress REST (קריאה). מוגדרים במשתני סביבה; בלי הגדרה → not_configured
  saas/billing.py  ממשק ספק + Paddle (Stripe לא תומך בישראל). webhook חתום (Paddle-Signature) + billing_events לאידמפוטנטיות
  saas/recovery.py שחזור סיסמה (אסימון hash חד-פעמי 30 דק', SMTP או קישור ממנהל)
  static/welcome.html  אתר שיווקי ציבורי (/welcome) · static/sw.js + manifest.webmanifest = PWA
  intelligence/  engines.py (anthropic / ollama / rules — מציג איזה פעיל) · analyst.py · personas_ai.py · client.py (עלויות)
  monitor.py     Smart Monitor: tick כל דקה מה-worker, השוואה, התראות new/fixed/score
  pulse/         ClientPulse OS (/pulse) — בקרת לקוחות לסוכנויות פרסום: engine (רמזור סטטיסטי, בריאות, הזדמנויות, סיכון, רווחיות) ·
                 service (התראות→משימות→אישור→בדיקה חוזרת, 9 אוטומציות עם יומן+dedupe, Demo Lab, CSV) · ask · scheduler · report · routes.
                 agents.py = צוות 6 תפקידים מעל הקיים (בקרה/קמפיינים/לידים/אסטרטגיה/ביצוע/מנהל ראשי): /api/pulse/agents/brief · /clients/{id}/insight · POST /agents/act. engine: rules פירוט: clientpulse/README.md
  fit/           MY FIT (/fit) — אפליקציית כושר ותזונה אישית (PWA): calc (BMR/TDEE, בלי כפילויות) · nutrition (עברית חופשית + USDA + ברקוד) · service · health (Apple קובץ/קיצור דרך, WHOOP OAuth) · coach. **v3: עצמאית בדפדפן (local.js + foods-db.js + cloud.js), בלי WHOOP/Apple, מתארחת כ-Artifact.** פירוט: MYFIT.md
  report/        data.py · pdf.py (PDF ע"י Chromium)
  static/demo-store/  חנות דמו "סדנת פשתן" עם בעיות מכוונות (חלון קופץ, מדיניות דלה, כפתור לא בולט, קופה עם הרשמה כפויה, קישור שבור…)
  db.py          SQLite + מיגרציות (user_version=4: business_profiles, actions, activity, missions, clients, password_resets, billing_events): agent_runs, fix_previews, monitors, notifications, findings.fix_status/priority…
```
- **מנועי AI (engines.py):** `P1_AI_ENGINE=auto|anthropic|gemini|ollama|rules` (auto: anthropic → gemini → ollama). Gemini: `GEMINI_API_KEY` (חינם), `P1_GEMINI_MODEL`, בענן Claude Code: `P1_GEMINI_PROXY_KEY=1` כשהמפתח מוזרק ע"י ה-proxy. Ollama: `P1_OLLAMA_URL`, `P1_OLLAMA_MODEL` (ברירת מחדל qwen2.5:7b-instruct), `P1_OLLAMA_VISION=1`.
  Claude: `claude-opus-5-5`, adaptive thinking, structured outputs, `fallbacks: "default"`. כל קריאה ב-`ai_runs` (Ollama = עלות 0).
- **Live Mission Control:** `GET /api/audits/{id}/stream` (SSE, נתונים מה-DB בלבד, אירוע `end` בסיום).
- **אירועי יומן:** `audit_events(kind, message, page_url, screenshot_id, ref=step, agent)`.

## API עיקרי (בנוסף לקודם)
| Path | |
|---|---|
| `GET /api/audits/{id}/stream` | SSE חי |
| `POST /api/audits/{id}/stop` · `/resume` | עצירה · חידוש סוכנים שלא הסתיימו |
| `GET /api/audits/{id}/fixes` · `POST /api/findings/{id}/preview` · `PATCH /api/findings/{id}/fix` | Fix Studio |
| `GET/POST /api/sites` · `PUT /api/sites/{id}/monitor` · `GET /api/sites/{id}/progress` | אתרים מורשים + Smart Monitor |
| `GET /api/notifications` · `POST /api/notifications/read` | התראות |
| `GET /api/engines` · `POST /api/demo/start` | מנועים · בדיקת דמו |
| `GET/PUT /api/business/profile` · `GET /api/business/overview` · `/weekly` · `/timeline` · `POST /api/business/brief` | Business OS |
| `GET/POST /api/actions` · `POST /api/actions/{id}/approve` · `/reject` · `GET /api/actions/{id}/package.html` | מרכז אישורים |
| `GET /api/billing` · `POST /api/billing/checkout` · `/portal` · `/webhook` | תשלומים (Paddle) |
| `POST /api/auth/forgot` · `/api/auth/reset` · `POST /api/admin/reset-link` | שחזור סיסמה |
| `POST /api/ceo/intent` · `GET /api/ceo/today` · `GET/POST /api/missions` | P1 CEO |
| `GET /api/agency` · `POST /api/agency/clients` · `/clients/{id}/audit` · `POST/DELETE /api/agency/demo` | סוכנות |
| `GET /api/business/value` · `GET /api/departments` · `GET /api/integrations` | ערך · מחלקות · חיבורים |
| `POST /api/studio/run` · `GET /api/studio/history` · `GET/POST /api/leads` · `PATCH/DELETE /api/leads/{id}` · `POST /api/leads/{id}/triage` | סוכני מחלקות + לידים |
| `POST/GET /api/autopilot` · `GET /api/autopilot/{id}` | Autopilot |
| `GET/POST /api/pages` · `/{id}/edit` · `/restore` · `/preview` · `/export` · `/publish` · `/unpublish` · `GET /p/{id}/` · `POST /p/{id}/lead` | דפי נחיתה |
| `POST/GET /api/videos` · `GET /api/videos/{id}.mp4` | וידאו |
| `POST /api/leads/{id}/send` (באישור) · `GET /api/leads/export.csv` · `GET/POST /api/whatsapp/webhook` · `GET /api/integrations/{shopify|wordpress}/test` | CRM + חיבורים |
| `GET /welcome` · `GET /api/public/plans` · `/manifest.webmanifest` · `/sw.js` | ציבורי |
(קיימים: auth, audits, report.pdf, compare, methodology, tasks, dashboard, account, admin, conversations.)

## פקודות
```bash
python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
python -m playwright install chromium     # מקומי (בענן: /opt/pw-browsers)
npm install && npm run typecheck
uvicorn app.main:app --port 8000          # http://localhost:8000 → מצב הדגמה: #/demo
python -m pytest -q                       # ~3 דק' — כולל מסעות רכישה + 5 סוכנים + תצוגות Fix Studio בדפדפן אמיתי
```
משתני סביבה נוספים: `P1_RUN_WORKER` (0 = worker נפרד: `python -m app.worker`), `P1_COOKIE_SECURE=1`, `P1_ALLOW_SIGNUP`,
`P1_DEV_ALLOW_PRIVATE_TARGETS=1` (**פיתוח בלבד**), `P1_MAX_CONCURRENT_AUDITS`.

## תוכנית
- ✅ 1 בסיס · ✅ 2 MVP Auditor · ✅ 3 מקצה לקצה + SaaS + עיצוב v2
- ✅ **3.0 (נוכחי):** Fix Studio (תצוגה מקדימה אמיתית + Before/After + סטטוס יישום) · 5 סוכני לקוח גולשים (rules) ·
  Live Mission Control (SSE) · Conversion Intelligence + סדר עדיפויות · Design System 3.0 · Smart Monitor + התראות · Demo Experience · מנועי AI מודולריים
- ✅ **Business OS (נוכחי):** מרכז פיקוד (3 הפעולות הבאות) · פרופיל עסק · מרכז אישורים · אימות תיקון במדידה · ציר צמיחה · דוח שבועי ·
  PWA לאייפון · אתר שיווקי + מחשבון חיסכון · Paddle (מוק) · שחזור סיסמה · Dockerfile (לא נבנה). פירוט: `PROGRESS.md`. מה חסר מהמשתמש: `REQUIREMENTS.md`.
- ✅ **CEO v2 (נוכחי):** מסך "מה תרצה להשיג היום?" + שיחת P1 CEO · בדיקת טפסים/WhatsApp · Agency Mode + 15 לקוחות דמו · מרכז הערך · 6 מחלקות · מרכז חיבורים.
- ✅ **AI חינמי:** מנוע Gemini (פעיל ונבדק אמיתי) · סטודיו סוכנים · לידים · פריסה ל-HF דרך GitHub Action (`DEPLOY.md`). מחכה: HF_TOKEN מהמשתמש.
- ✅ **מנהל עסק מבצע:** Autopilot (סוכנים ברצף + handoff) · בונה דפי נחיתה · סרטוני MP4 · CRM (תזכורות, משפך, שליחה באישור) · WhatsApp/Shopify/WordPress (מוכנים, לא מחוברים) · מחקר מתחרים (ביקור באתרים מהפרופיל).
  ידוע: חיפוש Google בתוך Gemini לא כלול במסלול החינמי (quota 0).
- ✅ **חיבורים לכל לקוח:** מסך "החשבונות שלי" · קוד הטמעה לטפסים (נבדק חוצה-אתרים באייפון) · כספת מוצפנת · GA4 OAuth (מוכן) · WooCommerce.
- ✅ **ClientPulse OS:** `/pulse` — רמזור לקוחות לסוכנויות, תיק לקוח 360, משימות ואישורים, אוטומציות מתוזמנות, Ask, הוכחת ערך, Demo Lab (50 לקוחות דמו), ייבוא CSV. מקור: Artifact ClientPulse 2.0 (גיבוי ב-clientpulse/legacy).
- **הבא:** מתאם Meta Ads / Google Ads ל-ClientPulse · פריסה (באישור) · בדיקת טפסי לידים/וואטסאפ · התראות וואטסאפ/מייל · ModelBrain לסוכנים (Ollama/Claude מחליטים על הצעד הבא) · שכתוב AI ב-Fix Studio כשמנוע זמין · Postgres + worker נפרד + Redis ·
  אימות בעלות (meta/DNS) · איפוס סיסמה/אימות מייל · צוותים · אחסון S3 · Shopify OAuth (store_data) · ספק תשלומים · פריסה (Docker) · תרגום טקסטי כללים לאנגלית.

## סטטוס וידוע
- נבדק: pytest מלא (כולל בדפדפן אמיתי), typecheck, מעבר מלא בדפדפן על חנות הדמו (מחשב + iPhone).
- **מודל שפה פעיל בסביבת הפיתוח: Gemini (מסלול חינמי)** — המפתח ב-`.env` המקומי (לא ב-git). שרשרת גיבוי אוטומטית בין מודלי Flash כשמודל עמוס (503).
  נבדק אמיתי: ניתוח AI של בדיקה (4 ממצאי ai, 40 שנ'), סיכום CEO, אסטרטגיה, מודעות, שירות לקוחות (מעביר לנציג כשאין מידע), ייעוץ, סיווג ליד. ollama.com / Hugging Face חסומים ברשת.
  **הבדיקות האוטומטיות תמיד רצות עם P1_AI_ENGINE=rules** (conftest) — לא קוראות למודל אמיתי.
- חנויות אמיתיות מהאינטרנט חסומות בסביבת הענן (pypi.org פתוח). בדיקות: חנויות fixtures + חנות הדמו.
- חנות הדמו רצה על http://localhost → ממצא "אין HTTPS" נכון לסביבה הזו (בפריסה עם HTTPS ייעלם).
- SQLite + worker בתהליך השרת — מתאים לפיילוט. `data-backup-v1/` = גיבוי נתוני פיתוח ישנים (לא ב-git).
