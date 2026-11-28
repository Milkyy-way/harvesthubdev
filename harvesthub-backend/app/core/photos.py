"""Farm and product photos go out as a resized copy (release check, 2026-11-28).

Farmers upload photos straight from their phone, 1–12 MB each, and every
customer's app used to download them at that size: Home, farm pages and
search showed empty boxes while they loaded on mobile data. Supabase Storage
makes a smaller copy on request (and caches it): the same path under
/render/image/ instead of /object/, fitted inside a box, never enlarged, the
shape kept. A 2.6 MB photo comes back at about 100 KB.

Only response schemas use `Photo`. What the app sends in (a new product
photo) is still the original /object/ address the backend checks."""
from typing import Annotated, Optional

from pydantic import AfterValidator

from app.core.config import settings

BUCKET = "farmer-photos"
# 1200 px is sharp across a phone's full width; "contain" keeps the shape
# (without it Supabase crops to the width and keeps the full height).
RESIZE = "width=1200&height=1200&resize=contain&quality=75"


def small_photo(url: Optional[str]) -> Optional[str]:
    base = settings.SUPABASE_URL.rstrip("/")
    original = f"{base}/storage/v1/object/public/{BUCKET}/"
    if not url or not url.startswith(original):
        return url
    path, _, query = url[len(original):].partition("?")
    # Keep the ?v= the upload added: a new photo is a new address, so phones
    # don't keep showing the old one.
    return f"{base}/storage/v1/render/image/public/{BUCKET}/{path}?{RESIZE}" + (f"&{query}" if query else "")


Photo = Annotated[Optional[str], AfterValidator(small_photo)]
