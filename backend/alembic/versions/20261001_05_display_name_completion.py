"""Track whether a user completed their display name after registration."""

import sqlalchemy as sa

from alembic import op

revision = "20261001_05"
down_revision = "20260925_04"
branch_labels = None
depends_on = None


def has_column(table: str, column: str) -> bool:
    inspector = sa.inspect(op.get_bind())
    return column in {item["name"] for item in inspector.get_columns(table)}


def upgrade() -> None:
    if not has_column("users", "display_name_completed"):
        op.add_column(
            "users",
            sa.Column("display_name_completed", sa.Boolean(), nullable=False, server_default=sa.true()),
        )


def downgrade() -> None:
    if has_column("users", "display_name_completed"):
        op.drop_column("users", "display_name_completed")
