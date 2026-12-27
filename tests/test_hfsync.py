"""גיבוי/שחזור בסיס הנתונים ל-Hugging Face — עם פונקציות מדומות (בתוך הבדיקה בלבד)."""
import sqlite3
import sys
import types

from app import hfsync


def test_restore_and_upload(tmp_path, monkeypatch):
    store = {}
    fake = types.ModuleType("huggingface_hub")
    fake.create_repo = lambda *a, **k: None

    def upload_file(path_or_fileobj, path_in_repo, repo_id, repo_type, token, commit_message):
        store[path_in_repo] = open(path_or_fileobj, "rb").read()

    def hf_hub_download(repo, fname, repo_type, token, force_download):
        if fname not in store:
            raise FileNotFoundError
        p = tmp_path / "dl.db"
        p.write_bytes(store[fname])
        return str(p)

    fake.upload_file, fake.hf_hub_download = upload_file, hf_hub_download
    monkeypatch.setitem(sys.modules, "huggingface_hub", fake)
    db = tmp_path / "data" / "p1.db"
    assert not hfsync.restore(db)  # בלי הגדרות — לא עושה כלום
    monkeypatch.setenv("HF_TOKEN", "x")
    monkeypatch.setenv("P1_HF_BACKUP_REPO", "me/myfit-data")
    assert not hfsync.restore(db)  # התקנה ראשונה: אין גיבוי
    db.parent.mkdir(parents=True)
    c = sqlite3.connect(db); c.execute("CREATE TABLE t (x)"); c.execute("INSERT INTO t VALUES (42)"); c.commit(); c.close()
    assert hfsync._upload(db) and "p1.db" in store
    db.unlink()
    assert hfsync.restore(db)  # שרת חדש: הנתונים חוזרים
    assert sqlite3.connect(db).execute("SELECT x FROM t").fetchone()[0] == 42
    assert not hfsync.restore(db)  # כבר קיים מקומית — לא דורס
