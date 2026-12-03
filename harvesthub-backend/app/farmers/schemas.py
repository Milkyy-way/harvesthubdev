from pydantic import BaseModel
from typing import Optional

from app.promotions.schemas import FarmPromoOut
from app.core.photos import Photo

class FarmerFeedCard(BaseModel):
    id: str
    farm_name: str
    photo_url: Photo
    distance_km: float
    matched_categories: list[str]
    # Every farm offers pickup; this says whether it can also deliver to this
    # customer (home or their pod), for "Pickup & delivery" vs "Pickup only".
    delivers: bool = False

class FarmerFeedResponse(BaseModel):
    items: list[FarmerFeedCard]
    limit: int
    offset: int
    total: int

class FarmerSpotlightCard(BaseModel):
    id: str
    farm_name: str
    photo_url: Photo
    distance_km: float
    average_rating: Optional[float]
    rating_count: int

class FarmerSpotlightResponse(BaseModel):
    items: list[FarmerSpotlightCard]

class CertificationOut(BaseModel):
    cert_type: str
    cert_name: str

class FarmerDetailOut(BaseModel):
    id: str
    farm_name: str
    photo_url: Photo
    bio: Optional[str]
    address_city: Optional[str]
    address_state: Optional[str]
    distance_km: Optional[float]
    farm_types: list[str]
    years_in_operation: Optional[int]
    average_rating: Optional[float]
    rating_count: int
    certifications: list[CertificationOut]
    # Promo codes the farm chose to show, that work right now.
    promotions: list[FarmPromoOut] = []
    # "Tue–Sat 9 AM–5 PM", or None when the farm takes no pickup orders yet
    # (2026-12-02).
    pickup_hours: Optional[str] = None
