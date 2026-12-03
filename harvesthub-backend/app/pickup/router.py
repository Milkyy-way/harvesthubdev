from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.customers.service import get_current_customer
from app.farmers.service import get_current_farmer
from app.pickup import hours as pickup_hours

# Pickup hours and pickup times (app/pickup/hours.py, 2026-12-02).
farmer_router = APIRouter(prefix="/farmers/me/pickup", tags=["farmer pickup"])
customer_router = APIRouter(prefix="/pickup", tags=["pickup"])


class PickupHoursIn(BaseModel):
    weekday: int = Field(ge=0, le=6)  # 0 = Monday
    start_time: str  # "09:00", America/New_York
    end_time: str


class PickupSettingsIn(BaseModel):
    hours: list[PickupHoursIn] = Field(default_factory=list, max_length=21)
    prep_hours: int = Field(ge=0, le=pickup_hours.MAX_PREP_HOURS)


class PickupSettingsOut(BaseModel):
    hours: list[PickupHoursIn]
    prep_hours: int
    summary: Optional[str] = None


class PickupSlotOut(BaseModel):
    starts_at: str
    ends_at: str
    label: str  # "Sat, Dec 6 · 9 AM–12 PM"
    day: str  # "Today", "Tomorrow" or "Sat, Dec 6"
    time: str  # "9 AM–12 PM"


class FarmPickupOptionOut(BaseModel):
    farmer_id: str
    available: bool
    reason: Optional[str] = None
    hours_summary: Optional[str] = None
    prep_hours: int
    slots: list[PickupSlotOut]


class PickupOptionsOut(BaseModel):
    farms: list[FarmPickupOptionOut]


@farmer_router.get("/settings", response_model=PickupSettingsOut)
def read_settings(db: Session = Depends(get_db), farmer=Depends(get_current_farmer)):
    return pickup_hours.get_settings(db, farmer.id)


@farmer_router.put("/settings", response_model=PickupSettingsOut)
def save_settings(payload: PickupSettingsIn, db: Session = Depends(get_db), farmer=Depends(get_current_farmer)):
    return pickup_hours.update_settings(db, farmer.id, [h.model_dump() for h in payload.hours], payload.prep_hours)


@customer_router.get("/options", response_model=PickupOptionsOut)
def read_options(
    farmer_ids: str = Query(..., max_length=2000, description="Comma-separated farmer ids from the cart"),
    db: Session = Depends(get_db),
    customer=Depends(get_current_customer),
):
    ids = [i for i in (s.strip() for s in farmer_ids.split(",")) if i][:20]
    return {"farms": pickup_hours.options(db, ids, datetime.now(timezone.utc))}
