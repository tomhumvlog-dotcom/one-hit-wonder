"""Store Meta-policy moderation scores on posts and media."""

import sqlalchemy as sa

from alembic import op

revision = "20261008_07"
down_revision = "20261004_06"
branch_labels = None
depends_on = None


def add_if_missing(table: str, column: sa.Column) -> None:
    inspector = sa.inspect(op.get_bind())
    if column.name not in {item["name"] for item in inspector.get_columns(table)}:
        op.add_column(table, column)


def drop_if_present(table: str, column_name: str) -> None:
    inspector = sa.inspect(op.get_bind())
    if column_name in {item["name"] for item in inspector.get_columns(table)}:
        op.drop_column(table, column_name)


def upgrade() -> None:
    for table in ("posts", "media"):
        add_if_missing(table, sa.Column("moderation_score", sa.Integer(), nullable=True))
        add_if_missing(table, sa.Column("moderation_category", sa.String(length=80), nullable=True))
        add_if_missing(table, sa.Column("moderation_rationale", sa.Text(), nullable=True))
        add_if_missing(table, sa.Column("moderation_policy_url", sa.String(length=500), nullable=True))


def downgrade() -> None:
    for table in ("media", "posts"):
        for column in ("moderation_policy_url", "moderation_rationale", "moderation_category", "moderation_score"):
            drop_if_present(table, column)
