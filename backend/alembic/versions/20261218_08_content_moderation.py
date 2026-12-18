"""Add automated content moderation and media safety columns.

Revision ID: 20261218_08
Revises: 20261018_07
"""

import sqlalchemy as sa
from alembic import op

revision = "20261218_08"
down_revision = "20261018_07"
branch_labels = None
depends_on = None

MODERATION_ENUM = sa.Enum(
    "PENDING", "ALLOW", "LABEL", "REVIEW", "BLOCK", name="moderationaction"
)


def has_column(table: str, column: str) -> bool:
    inspector = sa.inspect(op.get_bind())
    return column in {item["name"] for item in inspector.get_columns(table)}


def has_index(table: str, index_name: str) -> bool:
    inspector = sa.inspect(op.get_bind())
    return index_name in {item["name"] for item in inspector.get_indexes(table)}


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        MODERATION_ENUM.create(bind, checkfirst=True)

    media_columns = [
        ("ai_score", sa.Column("ai_score", sa.Float(), nullable=True)),
        ("safety_label", sa.Column("safety_label", sa.String(length=20), nullable=True)),
        ("safety_score", sa.Column("safety_score", sa.Float(), nullable=True)),
        ("ocr_text", sa.Column("ocr_text", sa.Text(), nullable=True)),
    ]
    for name, column in media_columns:
        if not has_column("media", name):
            op.add_column("media", column)

    post_columns = [
        (
            "moderation_status",
            sa.Column(
                "moderation_status",
                MODERATION_ENUM,
                nullable=False,
                server_default="PENDING",
            ),
        ),
        (
            "moderation_policies",
            sa.Column(
                "moderation_policies",
                sa.JSON(),
                nullable=False,
                server_default=sa.text("'[]'"),
            ),
        ),
        ("moderation_confidence", sa.Column("moderation_confidence", sa.Float(), nullable=True)),
        ("moderation_reason", sa.Column("moderation_reason", sa.Text(), nullable=True)),
        ("moderated_at", sa.Column("moderated_at", sa.DateTime(timezone=True), nullable=True)),
    ]
    for name, column in post_columns:
        if not has_column("posts", name):
            op.add_column("posts", column)
    if not has_index("posts", "ix_posts_moderation_status"):
        op.create_index("ix_posts_moderation_status", "posts", ["moderation_status"])

    reply_columns = [
        (
            "is_blocked",
            sa.Column("is_blocked", sa.Boolean(), nullable=False, server_default=sa.false()),
        ),
        (
            "moderation_status",
            sa.Column(
                "moderation_status",
                MODERATION_ENUM,
                nullable=False,
                server_default="PENDING",
            ),
        ),
        (
            "moderation_policies",
            sa.Column(
                "moderation_policies",
                sa.JSON(),
                nullable=False,
                server_default=sa.text("'[]'"),
            ),
        ),
        ("moderation_confidence", sa.Column("moderation_confidence", sa.Float(), nullable=True)),
        ("moderation_reason", sa.Column("moderation_reason", sa.Text(), nullable=True)),
        ("moderated_at", sa.Column("moderated_at", sa.DateTime(timezone=True), nullable=True)),
    ]
    for name, column in reply_columns:
        if not has_column("replies", name):
            op.add_column("replies", column)
    if not has_index("replies", "ix_replies_is_blocked"):
        op.create_index("ix_replies_is_blocked", "replies", ["is_blocked"])
    if not has_index("replies", "ix_replies_moderation_status"):
        op.create_index("ix_replies_moderation_status", "replies", ["moderation_status"])


def downgrade() -> None:
    if has_index("replies", "ix_replies_moderation_status"):
        op.drop_index("ix_replies_moderation_status", table_name="replies")
    if has_index("replies", "ix_replies_is_blocked"):
        op.drop_index("ix_replies_is_blocked", table_name="replies")
    for name in (
        "moderated_at",
        "moderation_reason",
        "moderation_confidence",
        "moderation_policies",
        "moderation_status",
        "is_blocked",
    ):
        if has_column("replies", name):
            op.drop_column("replies", name)

    if has_index("posts", "ix_posts_moderation_status"):
        op.drop_index("ix_posts_moderation_status", table_name="posts")
    for name in (
        "moderated_at",
        "moderation_reason",
        "moderation_confidence",
        "moderation_policies",
        "moderation_status",
    ):
        if has_column("posts", name):
            op.drop_column("posts", name)

    for name in ("ocr_text", "safety_score", "safety_label", "ai_score"):
        if has_column("media", name):
            op.drop_column("media", name)

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        MODERATION_ENUM.drop(bind, checkfirst=True)
