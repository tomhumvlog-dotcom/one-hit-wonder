"""Store Vice Social City leaderboard scores."""

from alembic import op
import sqlalchemy as sa

revision = "20261020_09"
down_revision = "20261019_08"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "game_leaderboard",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("cash", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("wanted", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("distance_driven", sa.Float(), nullable=False, server_default="0"),
        sa.Column("missions_completed", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("score", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_game_leaderboard_score", "game_leaderboard", ["score"])


def downgrade() -> None:
    op.drop_table("game_leaderboard")
