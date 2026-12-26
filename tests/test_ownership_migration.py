"""Verify the incremental ownership migration against a legacy SQLite schema."""

from pathlib import Path
from runpy import run_path

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations


def test_upgrade_preserves_legacy_rows_and_scopes_unique_constraints():
    path = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "39a431df9c82_scope_students_and_tags.py"
    migration = run_path(str(path))
    tables = (("students", "email"), ("tags", "name"))

    with sa.create_engine("sqlite://").begin() as db:
        db.exec_driver_sql("CREATE TABLE users (id INTEGER PRIMARY KEY)")
        db.exec_driver_sql("INSERT INTO users VALUES (1), (2)")
        for table, field in tables:
            db.exec_driver_sql(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY, {field} VARCHAR NOT NULL)")
            db.exec_driver_sql(f"CREATE UNIQUE INDEX ix_{table}_{field} ON {table} ({field})")
            db.exec_driver_sql(f"INSERT INTO {table} VALUES (1, 'legacy')")

        with Operations.context(MigrationContext.configure(db)):
            migration["upgrade"]()
            for table, field in tables:
                assert db.exec_driver_sql(f"SELECT id, {field}, owner_id FROM {table}").all() == [
                    (1, "legacy", None)
                ]
                db.exec_driver_sql(
                    f"INSERT INTO {table} (id, {field}, owner_id) VALUES (2, 'private', 1), (3, 'private', 2)"
                )
                with pytest.raises(sa.exc.IntegrityError):
                    db.exec_driver_sql(f"INSERT INTO {table} (id, {field}, owner_id) VALUES (4, 'private', 2)")
            with pytest.raises(RuntimeError, match="Resolve duplicate"):
                migration["downgrade"]()
            for table, _ in tables:
                db.exec_driver_sql(f"DELETE FROM {table} WHERE id = 3")
            migration["downgrade"]()
            for table, _ in tables:
                assert "owner_id" not in [column["name"] for column in sa.inspect(db).get_columns(table)]
