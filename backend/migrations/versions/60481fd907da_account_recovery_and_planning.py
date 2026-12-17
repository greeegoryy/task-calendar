"""Add optional scheduling and account recovery fields, preserving existing clients."""
from alembic import op
import sqlalchemy as sa

revision = "60481fd907da"
down_revision = "57d4ae92b16c"


def upgrade():
    op.create_table(
        "auth_limits",
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("expires", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer, nullable=False),
    )
    op.add_column("users", sa.Column("reset_hash", sa.String(64), unique=True))
    op.add_column("users", sa.Column("reset_expires", sa.DateTime(timezone=True)))
    op.add_column("tasks", sa.Column("series_id", sa.UUID))
    op.add_column("tasks", sa.Column("reminder_minutes", sa.Integer))
    op.add_column("tasks", sa.Column("remind_at", sa.DateTime(timezone=True)))
    op.add_column("tasks", sa.Column("reminder_language", sa.String(2)))
    op.create_index("ix_tasks_remind_at", "tasks", ["remind_at"])


def downgrade():
    op.drop_index("ix_tasks_remind_at", table_name="tasks")
    for field in ("series_id", "reminder_minutes", "remind_at", "reminder_language"):
        op.drop_column("tasks", field)
    op.drop_column("users", "reset_hash")
    op.drop_column("users", "reset_expires")
    op.drop_table("auth_limits")
