"""Store rejected content privately for appeal and admin review."""

import sqlalchemy as sa
from alembic import op

revision = "20261009_08"
down_revision = "20261008_07"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "moderation_cases",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("media_id", sa.Uuid(), nullable=True),
        sa.Column("private_media_path", sa.String(length=1000), nullable=True),
        sa.Column("content_type", sa.String(length=20), nullable=False),
        sa.Column("content_snapshot", sa.Text(), nullable=True),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("category", sa.String(length=80), nullable=False),
        sa.Column("rationale", sa.Text(), nullable=False),
        sa.Column("policy_url", sa.String(length=500), nullable=False),
        sa.Column("status", sa.Enum("REJECTED", "APPEALED", "APPROVED", "UPHELD", name="moderationcasestatus"), nullable=False, server_default="REJECTED"),
        sa.Column("appeal_message", sa.Text(), nullable=True),
        sa.Column("resolution_note", sa.Text(), nullable=True),
        sa.Column("moderator_id", sa.Uuid(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["media_id"], ["media.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["moderator_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_moderation_cases_user_id", "moderation_cases", ["user_id"])
    op.create_index("ix_moderation_cases_media_id", "moderation_cases", ["media_id"])
    op.create_index("ix_moderation_cases_status", "moderation_cases", ["status"])


def downgrade() -> None:
    op.drop_index("ix_moderation_cases_status", table_name="moderation_cases")
    op.drop_index("ix_moderation_cases_media_id", table_name="moderation_cases")
    op.drop_index("ix_moderation_cases_user_id", table_name="moderation_cases")
    op.drop_table("moderation_cases")
