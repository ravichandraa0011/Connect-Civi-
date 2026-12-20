import io
import time
import uuid
from decimal import Decimal
from pathlib import Path

import imagehash
import requests
from django.conf import settings
from django.db.models import Avg
from PIL import Image, ImageOps

from .models import (
    EngineerProfile,
    GeocodeCache,
    HireRequest,
    Project,
    Review,
)

_LAST_NOMINATIM_AT = 0.0


def compute_is_published(
    verification_status: str,
    user_suspended: bool,
    approved_built_count: int,
    approved_sample_plan_count: int,
) -> bool:
    if verification_status != EngineerProfile.VerificationStatus.VERIFIED:
        return False
    if user_suspended:
        return False
    return approved_built_count >= 1 or approved_sample_plan_count >= 5


def recalculate_engineer(profile: EngineerProfile) -> None:
    approved = profile.projects.filter(
        deleted_at__isnull=True, approval_status=Project.ApprovalStatus.APPROVED
    )
    built_count = approved.filter(kind=Project.Kind.BUILT).count()
    sample_count = approved.filter(kind=Project.Kind.SAMPLE_PLAN).count()

    profile.is_published = compute_is_published(
        profile.verification_status,
        profile.user.suspended_at is not None,
        built_count,
        sample_count,
    )

    completed_count = profile.received_hire_requests.filter(
        status=HireRequest.Status.COMPLETED
    ).count()
    visible_reviews = profile.reviews.filter(visibility=Review.Visibility.VISIBLE)
    review_count = visible_reviews.count()
    avg_rating = float(visible_reviews.aggregate(avg=Avg("rating"))["avg"] or 0.0)

    verified_base = 20.0 if profile.verification_status == EngineerProfile.VerificationStatus.VERIFIED else 0.0
    built_pts = min(built_count, 12) * 3.5
    sample_pts = min(sample_count, 5) * 1.2
    completed_pts = min(completed_count, 20) * 1.5
    exp_pts = min(max(profile.years_experience, 0), 40) * 0.25
    if review_count > 0:
        bayesian = (avg_rating * review_count + 3.5 * 2) / (review_count + 2)
        review_pts = bayesian * 3.0 + min(review_count, 10) * 0.4
    else:
        review_pts = 0.0

    score = round(verified_base + built_pts + sample_pts + completed_pts + exp_pts + review_pts, 1)
    profile.score = Decimal(f"{score:.1f}")
    profile.save(update_fields=["is_published", "score", "updated_at"])


def recalculate_all_rankings() -> None:
    published = list(
        EngineerProfile.objects.filter(is_published=True)
        .select_related("primary_city__region__country")
        .order_by("-score", "id")
    )

    city_counts: dict[str, int] = {}
    region_counts: dict[str, int] = {}
    country_counts: dict[str, int] = {}

    for idx, prof in enumerate(published, start=1):
        cid = prof.primary_city_id
        rid = prof.primary_city.region_id
        coid = prof.primary_city.region.country_id

        city_counts[cid] = city_counts.get(cid, 0) + 1
        region_counts[rid] = region_counts.get(rid, 0) + 1
        country_counts[coid] = country_counts.get(coid, 0) + 1

        prof.rank_city = city_counts[cid]
        prof.rank_region = region_counts[rid]
        prof.rank_country = country_counts[coid]
        prof.rank_world = idx
        prof.save(
            update_fields=["rank_city", "rank_region", "rank_country", "rank_world", "updated_at"]
        )


def process_project_photo(raw_bytes: bytes) -> dict:
    with Image.open(io.BytesIO(raw_bytes)) as img:
        img = ImageOps.exif_transpose(img)
        if max(img.width, img.height) < 800:
            raise ValueError("Photo longest side must be at least 800 pixels.")
        img.thumbnail((2000, 2000), Image.Resampling.LANCZOS)
        d_hash = str(imagehash.dhash(img))

        out_dir = Path(settings.MEDIA_ROOT) / "projects"
        out_dir.mkdir(parents=True, exist_ok=True)
        key = f"projects/{uuid.uuid4().hex}.webp"
        img.save(Path(settings.MEDIA_ROOT) / key, format="WEBP", quality=82)

        return {
            "storage_key": key,
            "width": img.width,
            "height": img.height,
            "d_hash": d_hash,
        }


def geocode_location(query: str) -> GeocodeCache | None:
    global _LAST_NOMINATIM_AT
    query_key = " ".join(query.strip().lower().split())
    if not query_key:
        return None

    cached = GeocodeCache.objects.filter(query_key=query_key).first()
    if cached:
        return cached

    elapsed = time.monotonic() - _LAST_NOMINATIM_AT
    if elapsed < 1.05:
        time.sleep(1.05 - elapsed)
    _LAST_NOMINATIM_AT = time.monotonic()

    resp = requests.get(
        "https://nominatim.openstreetmap.org/search",
        params={"q": query_key, "format": "json", "limit": 1},
        headers={"User-Agent": "CivilEngineerDirectory/2.0"},
        timeout=10,
    )
    resp.raise_for_status()
    rows = resp.json()
    if not rows:
        return None

    first = rows[0]
    return GeocodeCache.objects.create(
        query_key=query_key,
        latitude=float(first["lat"]),
        longitude=float(first["lon"]),
        display_name=first.get("display_name", query_key)[:255],
    )
