"""Batch-first meal prep models."""

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, ForeignKey, Integer, JSON, Numeric, String, Text, TIMESTAMP
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _now() -> datetime:
    return datetime.now(timezone.utc)


class PrepBatch(Base):
    __tablename__ = "prep_batches"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(255), nullable=False, default="This Week's Prep")
    cadence: Mapped[str] = mapped_column(String(20), nullable=False, default="big")  # big | small | custom
    target_days: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active")  # active | archived
    prep_data: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    shopping_overlay: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, default=_now)
    updated_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, default=_now, onupdate=_now)

    meals: Mapped[list["BatchMeal"]] = relationship(
        "BatchMeal",
        back_populates="batch",
        cascade="all, delete-orphan",
        order_by="BatchMeal.position, BatchMeal.created_at",
    )
    shopping_items: Mapped[list["BatchShoppingItem"]] = relationship(
        "BatchShoppingItem",
        back_populates="batch",
        cascade="all, delete-orphan",
        order_by="BatchShoppingItem.created_at",
    )


class BatchMeal(Base):
    __tablename__ = "batch_meals"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    batch_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("prep_batches.id", ondelete="CASCADE"), nullable=False
    )
    recipe_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False
    )
    servings: Mapped[float] = mapped_column(Numeric(5, 2), nullable=False, default=4.0)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, default=_now)

    batch: Mapped["PrepBatch"] = relationship("PrepBatch", back_populates="meals")
    recipe: Mapped["Recipe"] = relationship("Recipe")


class BatchShoppingItem(Base):
    """Stores checked/dismissed state and custom ad-hoc items for a PrepBatch."""

    __tablename__ = "batch_shopping_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    batch_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("prep_batches.id", ondelete="CASCADE"), nullable=False
    )
    item_key: Mapped[str] = mapped_column(String(255), nullable=False)
    ingredient_name: Mapped[str] = mapped_column(String(255), nullable=False)
    quantity: Mapped[float] = mapped_column(Numeric(8, 3), nullable=False, default=1.0)
    unit: Mapped[str] = mapped_column(String(50), nullable=False, default="")
    store_section: Mapped[str] = mapped_column(String(30), nullable=False, default="other")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    checked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    dismissed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_custom: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    checked_quantity: Mapped[float | None] = mapped_column(Numeric(8, 3), nullable=True)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, default=_now)

    batch: Mapped["PrepBatch"] = relationship("PrepBatch", back_populates="shopping_items")
