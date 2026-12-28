"""בונה את MY FIT כאתר סטטי שרץ כולו באייפון (בלי שרת): window.MYFIT_LOCAL=1, נתיבים יחסיים, PWA.
שימוש: python deploy/myfit-static/build.py [תיקיית_יעד]   (ברירת מחדל: dist/myfit)
את התיקייה מעלים לכל אחסון סטטי חינמי (למשל Hugging Face Space מסוג Static)."""
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "app" / "static" / "fit"
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "dist" / "myfit"


def main() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    for f in ["fit.js", "local.js", "cloud.js", "foods-db.js", "fit.css", "icon-180.png", "icon-192.png", "icon-512.png"]:
        shutil.copy(SRC / f, OUT / f)

    html = (SRC / "index.html").read_text(encoding="utf-8")
    html = html.replace("/fit/manifest.webmanifest", "./manifest.webmanifest")
    html = re.sub(r'(["\'])/static/fit/', r"\1./", html)
    html = html.replace('<script type="module"', '<script>window.MYFIT_LOCAL = 1;</script>\n<script type="module"', 1)
    html = html.replace("<title>MY FIT</title>", "<title>MY FIT</title>\n<meta name=\"claude:search\" content=\"אפליקציית כושר ותזונה אישית בעברית: רישום ארוחות בשפה חופשית עם ערכים מטבלת USDA, ספירת קלוריות וחלבון שנשארו, יומן אימונים עם טיימר מנוחה, מעקב משקל ומדידות עם גרפים, וסיכום שבועי. עיצוב נקי בהיר עם כרטיס כחול כהה. Calorie counter, workout log, weight tracker.\">", 1)
    (OUT / "index.html").write_text(html, encoding="utf-8")

    man = json.loads((SRC / "manifest.webmanifest").read_text(encoding="utf-8"))
    man.update(start_url="./", scope="./", background_color="#0A1430", theme_color="#F3F5FA")
    for i in man["icons"]:
        i["src"] = "./" + i["src"].rsplit("/", 1)[-1]
    (OUT / "manifest.webmanifest").write_text(json.dumps(man, ensure_ascii=False, indent=1), encoding="utf-8")

    ver = str(int((SRC / "fit.js").stat().st_mtime))
    (OUT / "sw.js").write_text(f"""// MY FIT (מקומי): מעטפת האפליקציה במטמון כדי שתיפתח גם בלי רשת. הנתונים עצמם נשמרים בענן הפרטי (בתוך Claude) או ב-IndexedDB, לא כאן.
const V = 'myfit-local-{ver}';
const SHELL = ['./', './index.html', './fit.js', './local.js', './cloud.js', './foods-db.js', './fit.css', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];
self.addEventListener('install', (e) => {{ e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); }});
self.addEventListener('activate', (e) => {{ e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); }});
self.addEventListener('fetch', (e) => {{
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {{ if (r.ok) {{ const cp = r.clone(); caches.open(V).then((c) => c.put(e.request, cp)); }} return r; }})
    .catch(() => caches.match(e.request, {{ ignoreSearch: true }}).then((m) => m || caches.match('./index.html'))));
}});
""", encoding="utf-8")
    (OUT / "README.md").write_text("---\ntitle: MY FIT\nemoji: 💪\ncolorFrom: blue\ncolorTo: indigo\nsdk: static\npinned: false\n---\n\nMY FIT — אפליקציית כושר ותזונה אישית. בלי שרת ובלי שירותים חיצוניים.\n", encoding="utf-8")
    print(f"נבנה: {OUT}")


if __name__ == "__main__":
    main()
