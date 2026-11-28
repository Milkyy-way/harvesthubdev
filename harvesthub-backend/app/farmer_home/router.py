from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.farmer_home import dashboard, service
from app.farmer_home.schemas import FarmerDashboardOut, FarmerHomeOut
from app.farmers.service import get_current_farmer

# The farmer app's Home feed and Dashboard tab (2026-11-28).
router = APIRouter(prefix="/farmers/me", tags=["farmer home"])


@router.get("/home", response_model=FarmerHomeOut)
def read_home(db: Session = Depends(get_db), farmer=Depends(get_current_farmer)):
    return service.build_home(db, farmer.id)


@router.get("/dashboard", response_model=FarmerDashboardOut)
def read_dashboard(
    period: str = Query("month"),  # week (Saturday to Friday) | month | year | all
    start: str | None = Query(None),  # the period's first day; this one when left out
    db: Session = Depends(get_db),
    farmer=Depends(get_current_farmer),
):
    return dashboard.build_dashboard(db, farmer.id, period, start)
