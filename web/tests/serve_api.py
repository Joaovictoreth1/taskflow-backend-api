"""Run the real API with a disposable SQLite database for browser tests."""

import os
import sys
from pathlib import Path
from secrets import token_urlsafe
from tempfile import TemporaryDirectory

import uvicorn


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    with TemporaryDirectory(prefix="taskflow-browser-") as directory:
        database = Path(directory) / "browser.db"
        os.environ["DATABASE_URL"] = "sqlite:///" + database.as_posix()
        os.environ["SECRET_KEY"] = token_urlsafe(32)
        uvicorn.run("app.main:app", host="127.0.0.1", port=int(sys.argv[1]))
