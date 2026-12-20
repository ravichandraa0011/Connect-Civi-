from pathlib import Path
from django.conf import settings
from django.contrib.auth.decorators import login_required, user_passes_test
from django.http import FileResponse, Http404, JsonResponse
from django.shortcuts import get_object_or_404, render
from django.utils import timezone

from .models import (
    AuditLog,
    City,
    Country,
    EngineerProfile,
    HireRequest,
    LicenseDocument,
    Project,
    Region,
    Review,
)
from .services import geocode_location, recalculate_all_rankings, recalculate_engineer


def home_view(request):
    top_five = (
        EngineerProfile.objects.filter(is_published=True)
        .select_related("user", "primary_city__region__country")
        .order_by("-score")[:5]
    )
    return render(
        request,
        "directory/home.html",
        {
            "countries": Country.objects.order_by("name"),
            "regions": Region.objects.order_by("name"),
            "cities": City.objects.order_by("name"),
            "top_five": top_five,
        },
    )


def browse_view(request, country_slug=None, region_slug=None, city_slug=None):
    engineers = EngineerProfile.objects.filter(is_published=True).select_related(
        "user", "primary_city__region__country"
    )
    if country_slug:
        engineers = engineers.filter(primary_city__region__country__slug=country_slug)
    if region_slug:
        engineers = engineers.filter(primary_city__region__slug=region_slug)
    if city_slug:
        engineers = engineers.filter(primary_city__slug=city_slug)

    return render(
        request,
        "directory/home.html",
        {
            "countries": Country.objects.order_by("name"),
            "top_five": engineers.order_by("-score"),
        },
    )


def engineer_detail_view(request, slug):
    profile = get_object_or_404(
        EngineerProfile.objects.select_related("user", "primary_city__region__country"),
        slug=slug,
        is_published=True,
    )
    projects = profile.projects.filter(
        deleted_at__isnull=True, approval_status=Project.ApprovalStatus.APPROVED
    ).prefetch_related("photos")
    reviews = profile.reviews.filter(visibility=Review.Visibility.VISIBLE).select_related("client")
    return JsonResponse(
        {
            "full_name": profile.user.full_name,
            "headline": profile.headline,
            "score": float(profile.score),
            "projects": [{"id": p.id, "title": p.title, "kind": p.kind} for p in projects],
            "reviews": [{"rating": r.rating, "text": r.text} for r in reviews],
        }
    )


def geocode_api_view(request):
    q = request.GET.get("q", "")
    cached = geocode_location(q)
    if not cached:
        return JsonResponse({"error": "Location not found."}, status=404)
    return JsonResponse(
        {
            "latitude": cached.latitude,
            "longitude": cached.longitude,
            "display_name": cached.display_name,
        }
    )


@login_required
def hire_request_detail_view(request, request_id):
    hire_req = get_object_or_404(HireRequest, id=request_id)
    if request.user.id not in (hire_req.client_id, hire_req.engineer.user_id):
        raise Http404("Request not found.")
    return JsonResponse(
        {
            "id": hire_req.id,
            "status": hire_req.status,
            "budget_min": hire_req.budget_min,
            "budget_max": hire_req.budget_max,
        }
    )


@login_required
@user_passes_test(lambda u: u.role == "ADMIN")
def admin_license_file_view(request, doc_id):
    doc = get_object_or_404(LicenseDocument, id=doc_id)
    base = Path(settings.PRIVATE_MEDIA_ROOT).resolve()
    target = (base / doc.storage_key).resolve()
    if not str(target).startswith(str(base) + "/"):
        raise Http404("Invalid license path.")
    return FileResponse(open(target, "rb"), content_type=doc.mime_type)


@login_required
@user_passes_test(lambda u: u.role == "ADMIN")
def admin_approve_license_view(request, engineer_id):
    profile = get_object_or_404(EngineerProfile, id=engineer_id)
    profile.verification_status = EngineerProfile.VerificationStatus.VERIFIED
    profile.verified_at = timezone.now()
    profile.verification_reject_reason = None
    profile.save()
    recalculate_engineer(profile)
    recalculate_all_rankings()
    AuditLog.objects.create(
        actor=request.user,
        action="ADMIN_APPROVE_LICENSE",
        target_type="EngineerProfile",
        target_id=profile.id,
    )
    return JsonResponse({"status": "VERIFIED"})
