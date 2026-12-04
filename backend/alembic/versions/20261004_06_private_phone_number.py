"""Store optional private phone number on user accounts."""

import sqlalchemy as sa

from alembic import op

revision = "20261004_06"
down_revision = "20261001_05"
branch_labels = None
depends_on = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "phone_number" not in {column["name"] for column in inspector.get_columns("users")}:
        op.add_column("users", sa.Column("phone_number", sa.String(length=32), nullable=True))


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "phone_number" in {column["name"] for column in inspector.get_columns("users")}:
        op.drop_column("users", "phone_number")
