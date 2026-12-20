from django.urls import path
from . import views

urlpatterns = [
    path("", views.home_view, name="home"),
    path("browse/", views.browse_view, name="browse"),
    path("browse/<slug:country_slug>/", views.browse_view, name="browse-country"),
    path("browse/<slug:country_slug>/<slug:region_slug>/", views.browse_view, name="browse-region"),
    path(
        "browse/<slug:country_slug>/<slug:region_slug>/<slug:city_slug>/",
        views.browse_view,
        name="browse-city",
    ),
    path("engineers/<slug:slug>/", views.engineer_detail_view, name="engineer-detail"),
    path("api/geocode/", views.geocode_api_view, name="geocode"),
    path("requests/<str:request_id>/", views.hire_request_detail_view, name="request-detail"),
    path("admin/licenses/<str:doc_id>/file/", views.admin_license_file_view, name="license-file"),
    path(
        "admin/verifications/<str:engineer_id>/approve/",
        views.admin_approve_license_view,
        name="approve-license",
    ),
]
