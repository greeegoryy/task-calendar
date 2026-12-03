"""Delete owned tasks when their user is deleted.

Revision ID: eda913f42529
Revises: 4582f8f7e37e
"""

from alembic import op


revision = "eda913f42529"
down_revision = "4582f8f7e37e"
branch_labels = None
depends_on = None

CONSTRAINT = "fk_tasks_user_id_users"


def upgrade() -> None:
    op.drop_constraint(CONSTRAINT, "tasks", type_="foreignkey")
    op.create_foreign_key(
        CONSTRAINT, "tasks", "users", ["user_id"], ["id"], ondelete="CASCADE"
    )


def downgrade() -> None:
    op.drop_constraint(CONSTRAINT, "tasks", type_="foreignkey")
    op.create_foreign_key(CONSTRAINT, "tasks", "users", ["user_id"], ["id"])
