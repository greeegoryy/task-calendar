"""Match the user audit index declared on AuditLog."""
from alembic import op

revision = "57d4ae92b16c"
down_revision = "eda913f42529"

INDEX = "ix_audit_logs_user_created"


def upgrade() -> None:
    op.create_index(INDEX, "audit_logs", ["user_id", "created_at"], if_not_exists=True)


def downgrade() -> None:
    op.drop_index(INDEX, table_name="audit_logs")
