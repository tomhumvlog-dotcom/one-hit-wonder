"""Add profile onboarding fields.

Revision ID: 20261219_09
Revises: 20261218_08
"""

import sqlalchemy as sa
from alembic import op

revision = "20261219_09"
down_revision = "20261218_08"
branch_labels = None
depends_on = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    columns = {column["name"] for column in inspector.get_columns("users")}
    if "display_name_completed" not in columns:
        op.add_column(
            "users",
            sa.Column(
                "display_name_completed",
                sa.Boolean(),
                nullable=False,
                server_default=sa.true(),
            ),
        )
    if "phone_number" not in columns:
        op.add_column("users", sa.Column("phone_number", sa.String(length=32), nullable=True))


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    columns = {column["name"] for column in inspector.get_columns("users")}
    if "phone_number" in columns:
        op.drop_column("users", "phone_number")
    if "display_name_completed" in columns:
        op.drop_column("users", "display_name_completed")
