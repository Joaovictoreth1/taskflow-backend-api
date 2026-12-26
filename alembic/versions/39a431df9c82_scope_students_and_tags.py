"""Scope student records and tags to their owners."""

import sqlalchemy as sa
from alembic import op

revision = "39a431df9c82"
down_revision = "204f57baebb7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table, field in (("students", "email"), ("tags", "name")):
        with op.batch_alter_table(table) as batch:
            batch.drop_index(f"ix_{table}_{field}")
            batch.add_column(sa.Column("owner_id", sa.Integer(), nullable=True))
            batch.create_foreign_key(
                f"fk_{table}_owner_id_users", "users", ["owner_id"], ["id"], ondelete="SET NULL"
            )
            batch.create_index(f"ix_{table}_owner_id", ["owner_id"])
            batch.create_unique_constraint(f"uq_{table}_owner_{field}", ["owner_id", field])


def downgrade() -> None:
    for table, field in (("students", "email"), ("tags", "name")):
        key = sa.column(field)
        duplicates = sa.select(key).select_from(sa.table(table, key)).group_by(key).having(sa.func.count() > 1)
        if op.get_bind().execute(duplicates.limit(1)).first() is not None:
            raise RuntimeError(f"Resolve duplicate {table}.{field} values before downgrading.")

    for table, field in (("students", "email"), ("tags", "name")):
        with op.batch_alter_table(table) as batch:
            batch.drop_constraint(f"uq_{table}_owner_{field}", type_="unique")
            batch.drop_index(f"ix_{table}_owner_id")
            batch.drop_constraint(f"fk_{table}_owner_id_users", type_="foreignkey")
            batch.drop_column("owner_id")
            batch.create_index(f"ix_{table}_{field}", [field], unique=True)
