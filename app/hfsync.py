"""שמירה קבועה של בסיס הנתונים כשרצים על Hugging Face Spaces (שם הדיסק נמחק בכל הפעלה מחדש).

מופעל רק כשמוגדרים HF_TOKEN ו-P1_HF_BACKUP_REPO (למשל username/myfit-data — מאגר Dataset פרטי, נוצר אוטומטית).
- בעלייה: אם אין בסיס נתונים מקומי — מורידים את הגיבוי האחרון ומשחזרים.
- בזמן ריצה: כל P1_HF_BACKUP_EVERY שניות (ברירת מחדל 180), אם הקובץ השתנה — עותק עקבי (sqlite backup) ומעלים.
- ביציאה מסודרת: גיבוי אחרון.
במקרה הגרוע (קריסה פתאומית) נאבדות רק הדקות שמאז הגיבוי האחרון.
"""
from __future__ import annotations

import atexit
import logging
import os
import shutil
import sqlite3
import tempfile
import threading
import time
from pathlib import Path

log = logging.getLogger("p1.hfsync")
FILE = "p1.db"


def _cfg() -> tuple[str, str] | None:
    tok, repo = os.environ.get("HF_TOKEN"), os.environ.get("P1_HF_BACKUP_REPO")
    return (tok, repo) if tok and repo else None


def restore(db_path: Path) -> bool:
    cfg = _cfg()
    if not cfg or db_path.exists():
        return False
    tok, repo = cfg
    try:
        from huggingface_hub import create_repo, hf_hub_download
        create_repo(repo, repo_type="dataset", private=True, exist_ok=True, token=tok)
        p = hf_hub_download(repo, FILE, repo_type="dataset", token=tok, force_download=True)
    except Exception as e:  # noqa: BLE001 — אין גיבוי עדיין (התקנה ראשונה) או שגיאת רשת
        log.warning("hfsync restore skipped", extra={"reason": type(e).__name__})
        return False
    db_path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(p, db_path)
    log.info("hfsync restored database from backup")
    return True


def _upload(db_path: Path) -> bool:
    cfg = _cfg()
    if not cfg or not db_path.exists():
        return False
    tok, repo = cfg
    from huggingface_hub import upload_file
    with tempfile.TemporaryDirectory() as d:
        snap = Path(d) / FILE
        src, dst = sqlite3.connect(db_path), sqlite3.connect(snap)
        try:
            src.backup(dst)  # עותק עקבי גם כשהשרת כותב באותו רגע
        finally:
            src.close()
            dst.close()
        upload_file(path_or_fileobj=str(snap), path_in_repo=FILE, repo_id=repo, repo_type="dataset", token=tok,
                    commit_message="backup")
    return True


def start(db_path: Path) -> None:
    if not _cfg():
        return
    every = int(os.environ.get("P1_HF_BACKUP_EVERY", "180"))
    state = {"mtime": db_path.stat().st_mtime if db_path.exists() else 0.0}

    def loop() -> None:
        while True:
            time.sleep(every)
            try:
                m = db_path.stat().st_mtime if db_path.exists() else 0.0
                if m and m != state["mtime"] and _upload(db_path):
                    state["mtime"] = m
            except Exception as e:  # noqa: BLE001
                log.warning("hfsync backup failed", extra={"reason": type(e).__name__})

    threading.Thread(target=loop, name="hfsync", daemon=True).start()

    def final() -> None:
        try:
            m = db_path.stat().st_mtime if db_path.exists() else 0.0
            if m and m != state["mtime"]:
                _upload(db_path)
        except Exception:  # noqa: BLE001
            pass

    atexit.register(final)
