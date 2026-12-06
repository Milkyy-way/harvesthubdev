"""The farmer's Home feed, Dashboard and stock alerts (2026-11-28), end to end
on the live preview setup. Needs migration 0044. Run after test_statements.py.

1. Home: the feed's parts, "Needs you now" most urgent first, stock lowest first,
   and the "Get your farm ready" checklist ticked from what Farm A has (2026-12-05).
2. Stock alerts, on a test product of Farm A ("ZZ Stock Alert Test", hidden
   again at the end): running low, then sold out, each told once; a restock
   clears it.
3. Dashboard: every period adds up, and a month's statement opens.
4. Customers get resized farm photos; overdue orders and delivery runs on
   Farm A's Home aren't worded as on time (release check, 2026-11-28).
"""
import requests

import hh
from seed import FARMS, customer_email

r = hh.Report("farmer-home")
farm = {f["key"]: hh.User(f["email"]) for f in FARMS}
a = farm["A"]
ORIGIN = hh.API.removesuffix("/api/v1")
TEST_PRODUCT = "ZZ Stock Alert Test"

print("\n== 1. Home")
home = a.get("/farmers/me/home")
r.check("the feed has its parts", set(home) >= {"attention", "orders", "deliveries", "stock", "deals"}, list(home))
prio = [x["priority"] for x in home["attention"]]
r.check("Needs you now is most urgent first", prio == sorted(prio), prio)
rank = {"out": 0, "low": 1, "ok": 2}
levels = [rank[s["level"]] for s in home["stock"] if s["is_active"]]
r.check("stock: sold out and running low first", levels == sorted(levels), [s["level"] for s in home["stock"]][:8])
r.check("every product says how many are left and its level",
        all({"quantity", "low_at", "level", "fill"} <= set(s) for s in home["stock"]))
setup = home.get("setup") or {}
r.check("the checklist has its five items", set(setup) == {"profile", "pickup_hours", "product", "delivery", "deal"}, setup)
r.check("Farm A has products and pickup hours, so those are ticked",
        setup.get("product") is True and setup.get("pickup_hours") is True, setup)

print("\n== 2. Stock alerts")
mine = {p["name"]: p for p in a.get("/farmers/me/products")}
if TEST_PRODUCT in mine:
    pid = mine[TEST_PRODUCT]["id"]
    a.call("PATCH", f"/farmers/me/products/{pid}", {"quantity_available": 10, "is_active": True})
else:
    pid = a.post("/farmers/me/products", {"name": TEST_PRODUCT, "category_slug": "vegetables", "price": 2.0, "unit": "bunch",
                                           "quantity_available": 10, "description": "Automated test: stock alerts"})["id"]
p = a.get(f"/farmers/me/products/{pid}")
r.check("typing 10: the full level is 10, running low at 2", (p["stocked_to"], p["low_at"], p["stock_level"]) == (10, 2, "ok"), p)


def told(kind):
    return hh.q1("select count(*) as n from notifications where profile_id = %(f)s and kind = %(k)s and title || ' ' || body like %(p)s",
                 f=a.id, k=kind, p=f"%{TEST_PRODUCT}%")["n"]


low0, out0 = told("stock_low"), told("stock_out")
hh.q("update products set quantity_available = 2 where id = %(p)s", p=pid)  # as if 8 were sold
hh.run_jobs()
r.check("2 left: Farm A is told it's running low, once", hh.wait_for(lambda: told("stock_low") == low0 + 1, timeout=20))
hh.run_jobs()
r.check("the next run doesn't tell it again", told("stock_low") == low0 + 1)
flagged = [x for x in a.get("/farmers/me/home")["attention"] if TEST_PRODUCT in x["title"] or TEST_PRODUCT in x["body"]]
r.check("Home's Needs you now says it's running low", bool(flagged), [x["title"] for x in a.get("/farmers/me/home")["attention"]])
hh.q("update products set quantity_available = 0 where id = %(p)s", p=pid)
hh.run_jobs()
r.check("0 left: told it's sold out", hh.wait_for(lambda: told("stock_out") == out0 + 1, timeout=20))
p = a.call("PATCH", f"/farmers/me/products/{pid}", {"quantity_available": 8})
p = a.get(f"/farmers/me/products/{pid}")
r.check("restocking to 8 clears it", p["stock_level"] == "ok" and hh.q1("select stock_alert from products where id = %(p)s", p=pid)["stock_alert"] is None, p)
a.call("PATCH", f"/farmers/me/products/{pid}", {"is_active": False})  # out of customers' sight again

print("\n== 3. Dashboard")
problems = []
for period in ("week", "month", "year", "all"):
    d = a.get("/farmers/me/dashboard", params={"period": period})
    s = d["summary"]
    parts = round(s["sales"] + s["delivery_fees"] - s["commission"] - s["refunds"] - s["charges"], 2)
    if abs(parts - s["earned"]) > 0.005:
        problems.append((period, "parts", parts, s["earned"]))
    if abs(round(sum(b["amount"] for b in d["series"]), 2) - s["earned"]) > 0.005:
        problems.append((period, "chart", sum(b["amount"] for b in d["series"]), s["earned"]))
    if abs(round(s["earned"] - s["cash_collected"], 2) - s["from_harvesthub"]) > 0.005:
        problems.append((period, "cash"))
    if sum(x["quantity"] for x in d["products"]) != s["items_sold"]:
        problems.append((period, "items"))
r.check("every period adds up: the parts, the chart, the cash and the items", not problems, problems)
week = a.get("/farmers/me/dashboard", params={"period": "week"})
r.check("a week is Saturday to Friday, 7 bars", len(week["series"]) == 7 and week["series"][0]["label"] == "Sat", [b["label"] for b in week["series"]])
money = week["money"]
r.check("payouts: next, last paid and what's owed are there", {"next_payout", "last_paid", "owed", "upcoming"} <= set(money), list(money))
try:
    a.get("/farmers/me/dashboard", params={"period": "week", "start": "2026-11-23"})
    r.check("a week that doesn't start on a Saturday is refused", False)
except hh.ApiError as e:
    r.check("a week that doesn't start on a Saturday is refused", e.status == 400, e)
month = a.get("/farmers/me/dashboard", params={"period": "month"})
link = a.post(f"/farmers/me/earnings/statements/{month['period']['start']}/link", params={"kind": "month"})
page = requests.get(ORIGIN + link["path"], timeout=30)
r.check("the month's statement opens", page.status_code == 200 and "Monthly statement" in page.text, page.status_code)

print("\n== 4. Photos and overdue wording (release check, 2026-11-28)")
# Customers get Supabase's resized copy of farm and product photos (fix list #37).
cust = hh.User(customer_email(8))
url = cust.get(f"/farmers/{farm['C'].id}").get("photo_url") or ""
if not url:
    r.note("Farm C has no photo, so the resized-photo checks were skipped")
else:
    r.check("a farm's photo goes out as the resized copy", "/storage/v1/render/image/public/farmer-photos/" in url and "resize=contain" in url, url[-120:])
    img = requests.get(url, timeout=60)
    r.check("the resized photo loads, under 300 KB",
            img.status_code == 200 and img.headers.get("Content-Type", "").startswith("image/") and len(img.content) < 300_000,
            (img.status_code, img.headers.get("Content-Type"), len(img.content)))
# Overdue things aren't worded as on time (fix list #38).
attention = a.get("/farmers/me/home")["attention"]
overdue = hh.q1("select min(released_to_farmer_at) + interval '24 hours' < now() as past from store_orders where farmer_id = %(f)s "
                "and status in ('pending_payment', 'paid') and fulfillment_method = 'pickup' and released_to_farmer_at <= now() - interval '20 hours'",
                f=a.id)["past"]
pack = next((x for x in attention if x["title"].startswith("Pack ")), None)
if overdue:
    r.check("orders past the cancel time: 'the customer can cancel now', not a time gone by",
            pack is not None and "can cancel" in pack["body"] and "From " not in pack["body"], pack)
missed_run = hh.q1("select count(*) as n from delivery_runs where farmer_id = %(f)s and status = 'scheduled' and window_ends_at < now()", f=a.id)["n"]
if missed_run:
    r.check("a delivery run that never started is urgent, not 'soon'",
            any(x["title"].endswith("didn't start") and x["tone"] == "urgent" for x in attention), [x["title"] for x in attention])

r.save()
