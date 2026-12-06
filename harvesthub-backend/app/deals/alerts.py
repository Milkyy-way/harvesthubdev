"""Telling customers near the farm about a new group deal (decided with the
user 2026-12-02). Run by the deals job (app/deals/closing.py::run).

  * Who: customers within ALERT_RADIUS_MILES of the farm (from where they
    browse: a saved place they chose, else home) who said yes to "Deals near
    me", plus everyone who follows the farm (following is asking for it).
    Not those who've already joined.
  * When: as soon as the deal opens, members first or not. Harvest Pass
    members hear "you're early"; others hear the % off and when it opens to
    them, so they know what membership gets them.
  * How often: at most one deal alert per customer per DAILY_GAP. Alerts that
    have to wait go out together ("3 new group deals near you"), dropping any
    deal that has closed meanwhile.
  * "Remind me when it opens" (customers without the Pass): told when the
    members' 24 hours end.
"""
from datetime import datetime, timedelta

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.geo import haversine_km
from app.core.models import Profile
from app.customers.models import CustomerPlace, CustomerProfile
from app.deals import customer as customer_side
from app.deals import service
from app.deals.models import ACTIVE, FarmFollow, GroupCommit, GroupDeal, GroupDealAlert, GroupDealReminder
from app.farmers.models import FarmerProfile
from app.membership import service as membership_service
from app.notifications.models import Notification, NotificationSettings
from app.notifications.service import Notice, notify_many

ALERT_RADIUS_MILES = 15
KM_PER_MILE = 1.609344
DAILY_GAP = timedelta(hours=24)
ALERT_KINDS = ("deal_published", "deals_nearby")
_JOINABLE = ("early_access", "live")


def _point(db: Session, customer: CustomerProfile) -> tuple[float | None, float | None]:
    """Where they browse from, without geocoding anything (a job, not a request)."""
    if customer.browse_place_id:
        place = db.get(CustomerPlace, customer.browse_place_id)
        if place is not None and place.latitude is not None:
            return place.latitude, place.longitude
    return customer.latitude, customer.longitude


def _nearby_opted_in(db: Session, farmer: FarmerProfile) -> set:
    if farmer is None or farmer.latitude is None:
        return set()
    rows = (
        db.query(CustomerProfile)
        .join(NotificationSettings, NotificationSettings.profile_id == CustomerProfile.id)
        .join(Profile, Profile.id == CustomerProfile.id)
        .filter(NotificationSettings.deal_alerts.is_(True), Profile.status == "active", Profile.role == "customer")
        .all()
    )
    out = set()
    for c in rows:
        lat, lon = _point(db, c)
        if lat is not None and haversine_km(lat, lon, farmer.latitude, farmer.longitude) / KM_PER_MILE <= ALERT_RADIUS_MILES:
            out.add(c.id)
    return out


def _joined(db: Session, deal_id) -> set:
    return {c for (c,) in db.query(GroupCommit.customer_id).filter(GroupCommit.deal_id == deal_id, GroupCommit.status == ACTIVE)}


def queue(db: Session, now: datetime) -> int:
    """A deal has opened: everyone who should hear about it goes on the list
    (members_told_at marks it done, once per deal)."""
    deals = (
        db.query(GroupDeal)
        .filter(GroupDeal.status.in_(_JOINABLE), GroupDeal.deadline_at > now, GroupDeal.members_told_at.is_(None))
        .all()
    )
    queued = 0
    for deal in deals:
        deal.members_told_at = now
        followers = {c for (c,) in db.query(FarmFollow.customer_id).filter(FarmFollow.farmer_id == deal.farmer_id)}
        audience = (followers | _nearby_opted_in(db, db.get(FarmerProfile, deal.farmer_id))) - _joined(db, deal.id)
        for customer_id in audience:
            db.execute(
                pg_insert(GroupDealAlert)
                .values(deal_id=deal.id, customer_id=customer_id, created_at=now)
                .on_conflict_do_nothing(index_elements=["deal_id", "customer_id"])
            )
        db.commit()
        queued += len(audience)
    return queued


def _context(db: Session, deal: GroupDeal, member: bool, now: datetime) -> dict:
    return {
        **customer_side.deal_context(db, deal),
        "member": member,
        "percent": round(service.payout_of(deal)["discount_percent"]),
        "members_only": now < deal.public_opens_at,
        "public_opens_at": deal.public_opens_at,
    }


def send(db: Session, now: datetime) -> int:
    """One alert per customer at most every DAILY_GAP: their one deal, or all
    their waiting deals together."""
    waiting = [c for (c,) in db.query(GroupDealAlert.customer_id).filter(GroupDealAlert.sent_at.is_(None)).distinct()]
    notices = []
    for customer_id in waiting:
        recent = (
            db.query(Notification.id)
            .filter(
                Notification.profile_id == customer_id,
                Notification.kind.in_(ALERT_KINDS),
                Notification.created_at > now - DAILY_GAP,
            )
            .first()
        )
        if recent is not None:
            continue
        rows = db.query(GroupDealAlert).filter(GroupDealAlert.customer_id == customer_id, GroupDealAlert.sent_at.is_(None)).all()
        deals = []
        for row in rows:
            row.sent_at = now
            deal = db.get(GroupDeal, row.deal_id)
            if (
                deal is not None
                and service.current_status(deal, now) in _JOINABLE
                and deal.deadline_at > now
                and customer_id not in _joined(db, deal.id)
            ):
                deals.append(deal)
        db.commit()
        if not deals:
            continue
        member = membership_service.has_member_benefits(db, customer_id)
        if len(deals) == 1:
            deal = deals[0]
            notices.append(Notice(customer_id, "deal_published", _context(db, deal, member, now), f"deal_alert:{deal.id}:{customer_id}"))
        else:
            farms = list(dict.fromkeys(customer_side.deal_context(db, d)["farm_name"] for d in deals))
            notices.append(
                Notice(
                    customer_id,
                    "deals_nearby",
                    {
                        "count": len(deals),
                        "best_percent": max(round(service.payout_of(d)["discount_percent"]) for d in deals),
                        "farms": farms,
                    },
                    f"deals_nearby:{customer_id}:{now:%Y%m%d%H%M}",
                )
            )
    notify_many(db, notices)
    return len(notices)


def remind_at_open(db: Session, now: datetime) -> int:
    """The members' 24 hours are over: "Remind me when it opens" goes out."""
    deals = db.query(GroupDeal).filter(GroupDeal.status == "live", GroupDeal.public_told_at.is_(None)).all()
    notices = []
    for deal in deals:
        deal.public_told_at = now
        joined = _joined(db, deal.id)
        households, shares = service.counts(db, deal.id)
        for row in db.query(GroupDealReminder).filter(GroupDealReminder.deal_id == deal.id, GroupDealReminder.sent_at.is_(None)):
            row.sent_at = now
            if row.customer_id in joined or deal.deadline_at <= now:
                continue
            notices.append(
                Notice(
                    row.customer_id,
                    "deal_open_reminder",
                    {
                        **_context(db, deal, False, now),
                        "spots_left": max(deal.capacity - households, 0),
                        "households": households,
                    },
                    f"deal_open_reminder:{deal.id}:{row.customer_id}",
                )
            )
        db.commit()
    notify_many(db, notices)
    return len(notices)
