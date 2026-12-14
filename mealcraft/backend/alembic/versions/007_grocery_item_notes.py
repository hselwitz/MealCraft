"""Add shopping notes column to grocery_items."""
from alembic import op
import sqlalchemy as sa

revision = "007"
down_revision = "006"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("grocery_items", sa.Column("notes", sa.Text(), nullable=True))


def downgrade():
    op.drop_column("grocery_items", "notes")
