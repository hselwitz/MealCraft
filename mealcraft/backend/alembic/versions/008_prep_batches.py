"""Add batch-first meal prep tables (prep_batches, batch_meals, batch_shopping_items)."""

from alembic import op
import sqlalchemy as sa

revision = "008"
down_revision = "007"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "prep_batches",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("cadence", sa.String(20), nullable=False, server_default="big"),
        sa.Column("target_days", sa.Integer(), nullable=False, server_default="4"),
        sa.Column("status", sa.String(20), nullable=False, server_default="active"),
        sa.Column("prep_data", sa.JSON(), nullable=True),
        sa.Column("shopping_overlay", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(), nullable=False),
    )
    op.create_table(
        "batch_meals",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("batch_id", sa.String(36), sa.ForeignKey("prep_batches.id", ondelete="CASCADE"), nullable=False),
        sa.Column("recipe_id", sa.String(36), sa.ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False),
        sa.Column("servings", sa.Numeric(5, 2), nullable=False, server_default="4.0"),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.TIMESTAMP(), nullable=False),
    )
    op.create_table(
        "batch_shopping_items",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("batch_id", sa.String(36), sa.ForeignKey("prep_batches.id", ondelete="CASCADE"), nullable=False),
        sa.Column("item_key", sa.String(255), nullable=False),
        sa.Column("ingredient_name", sa.String(255), nullable=False),
        sa.Column("quantity", sa.Numeric(8, 3), nullable=False, server_default="1.0"),
        sa.Column("unit", sa.String(50), nullable=False, server_default=""),
        sa.Column("store_section", sa.String(30), nullable=False, server_default="other"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("checked", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("dismissed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_custom", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("checked_quantity", sa.Numeric(8, 3), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(), nullable=False),
    )


def downgrade():
    op.drop_table("batch_shopping_items")
    op.drop_table("batch_meals")
    op.drop_table("prep_batches")
