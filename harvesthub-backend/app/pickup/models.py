from datetime import datetime
from sqlalchemy import Column, Integer, SmallInteger, Time, TIMESTAMP
from sqlalchemy.dialects.postgresql import UUID
from app.core.database import Base


class FarmPickupHours(Base):
    """When customers can collect orders at the farm, each week (0045).
    Wall-clock times in America/New_York, like FarmDeliveryWindow."""

    __tablename__ = "farm_pickup_hours"

    id = Column(UUID(as_uuid=True), primary_key=True)
    farmer_id = Column(UUID(as_uuid=True), nullable=False)
    weekday = Column(SmallInteger, nullable=False)  # 0 = Monday, like datetime.weekday()
    start_time = Column(Time, nullable=False)
    end_time = Column(Time, nullable=False)
    created_at = Column(TIMESTAMP(timezone=True), default=datetime.utcnow)


class FarmPickupSettings(Base):
    """How long the farm needs to pack an order before its pickup time (0045)."""

    __tablename__ = "farm_pickup_settings"

    farmer_id = Column(UUID(as_uuid=True), primary_key=True)
    prep_hours = Column(Integer, nullable=False, default=2)
    updated_at = Column(TIMESTAMP(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)
