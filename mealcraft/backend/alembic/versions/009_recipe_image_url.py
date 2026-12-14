"""Add image_url column to recipes for custom per-recipe food art."""

from alembic import op
import sqlalchemy as sa

revision = "009"
down_revision = "008"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("recipes", sa.Column("image_url", sa.String(512), nullable=True))


def downgrade():
    op.drop_column("recipes", "image_url")
