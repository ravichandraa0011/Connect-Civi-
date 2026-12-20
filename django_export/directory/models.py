import uuid
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.contrib.postgres.fields import ArrayField
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone


def new_id():
    return uuid.uuid4().hex


class TimeStampedModel(models.Model):
    id = models.CharField(primary_key=True, max_length=32, default=new_id, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class UserManager(BaseUserManager):
    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError("Email is required.")
        email = self.normalize_email(email).lower()
        extra_fields.setdefault("terms_accepted_at", timezone.now())
        user = self.model(email=email, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("role", User.Role.ADMIN)
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("email_verified_at", timezone.now())
        return self.create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin, TimeStampedModel):
    class Role(models.TextChoices):
        CLIENT = "CLIENT", "Client"
        ENGINEER = "ENGINEER", "Civil engineer"
        ADMIN = "ADMIN", "Administrator"

    email = models.EmailField(unique=True)
    role = models.CharField(max_length=16, choices=Role.choices, default=Role.CLIENT)
    full_name = models.CharField(max_length=120)
    phone = models.CharField(max_length=30, null=True, blank=True)
    terms_accepted_at = models.DateTimeField(default=timezone.now)
    email_verified_at = models.DateTimeField(null=True, blank=True)
    failed_login_count = models.IntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)
    suspended_at = models.DateTimeField(null=True, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True)
    is_demo = models.BooleanField(default=False)
    is_staff = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    objects = UserManager()

    def save(self, *args, **kwargs):
        self.email = self.email.lower()
        super().save(*args, **kwargs)


class EmailToken(TimeStampedModel):
    class Purpose(models.TextChoices):
        VERIFY_EMAIL = "VERIFY_EMAIL", "Verify email"
        RESET_PASSWORD = "RESET_PASSWORD", "Reset password"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="email_tokens")
    purpose = models.CharField(max_length=20, choices=Purpose.choices)
    token_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)


class Country(TimeStampedModel):
    name = models.CharField(max_length=100)
    iso_code = models.CharField(max_length=2, unique=True)
    slug = models.SlugField(unique=True)


class Region(TimeStampedModel):
    country = models.ForeignKey(Country, on_delete=models.CASCADE, related_name="regions")
    name = models.CharField(max_length=100)
    slug = models.SlugField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["country", "slug"], name="uniq_region_country_slug")
        ]


class City(TimeStampedModel):
    region = models.ForeignKey(Region, on_delete=models.CASCADE, related_name="cities")
    name = models.CharField(max_length=100)
    slug = models.SlugField()
    latitude = models.FloatField()
    longitude = models.FloatField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["region", "slug"], name="uniq_city_region_slug")
        ]


class Specialty(models.TextChoices):
    RESIDENTIAL = "RESIDENTIAL", "Residential"
    COMMERCIAL = "COMMERCIAL", "Commercial"
    STRUCTURAL = "STRUCTURAL", "Structural"
    ROADS = "ROADS", "Roads"
    WATER = "WATER", "Water"


class EngineerProfile(TimeStampedModel):
    class VerificationStatus(models.TextChoices):
        NOT_SUBMITTED = "NOT_SUBMITTED", "Not submitted"
        PENDING = "PENDING", "Pending"
        VERIFIED = "VERIFIED", "Verified"
        REJECTED = "REJECTED", "Rejected"
        SUSPENDED = "SUSPENDED", "Suspended"

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="engineer_profile")
    slug = models.SlugField(unique=True)
    headline = models.CharField(max_length=120)
    bio = models.TextField(max_length=1000, blank=True, default="")
    years_experience = models.IntegerField(
        default=0, validators=[MinValueValidator(0), MaxValueValidator(70)]
    )
    specialties = ArrayField(models.CharField(max_length=20, choices=Specialty.choices), default=list)
    primary_city = models.ForeignKey(City, on_delete=models.PROTECT, related_name="primary_engineers")
    service_cities = models.ManyToManyField(City, through="EngineerServiceCity", related_name="serviced_by")
    public_latitude = models.FloatField()
    public_longitude = models.FloatField()
    license_number = models.CharField(max_length=20, unique=True, null=True, blank=True)
    license_authority = models.CharField(max_length=120, blank=True, default="")
    license_region = models.ForeignKey(Region, on_delete=models.PROTECT, null=True, blank=True)
    license_expires_at = models.DateField(null=True, blank=True)
    verification_status = models.CharField(
        max_length=20, choices=VerificationStatus.choices, default=VerificationStatus.NOT_SUBMITTED
    )
    verification_reject_reason = models.TextField(null=True, blank=True)
    verified_at = models.DateTimeField(null=True, blank=True)
    is_published = models.BooleanField(default=False)
    score = models.DecimalField(max_digits=6, decimal_places=1, default=0.0)
    score_yesterday = models.DecimalField(max_digits=6, decimal_places=1, default=0.0)
    rank_city = models.IntegerField(null=True, blank=True)
    rank_region = models.IntegerField(null=True, blank=True)
    rank_country = models.IntegerField(null=True, blank=True)
    rank_world = models.IntegerField(null=True, blank=True)
    is_demo = models.BooleanField(default=False)


class EngineerServiceCity(models.Model):
    engineer = models.ForeignKey(EngineerProfile, on_delete=models.CASCADE)
    city = models.ForeignKey(City, on_delete=models.CASCADE)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["engineer", "city"], name="uniq_engineer_service_city")
        ]


class LicenseDocument(TimeStampedModel):
    engineer = models.ForeignKey(
        EngineerProfile, on_delete=models.CASCADE, related_name="license_documents"
    )
    storage_key = models.CharField(max_length=255)
    mime_type = models.CharField(max_length=64)
    original_file_name = models.CharField(max_length=255)
    size_bytes = models.IntegerField()
    uploaded_at = models.DateTimeField(default=timezone.now)


class Project(TimeStampedModel):
    class Kind(models.TextChoices):
        BUILT = "BUILT", "Built"
        SAMPLE_PLAN = "SAMPLE_PLAN", "Sample plan"

    class ApprovalStatus(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    engineer = models.ForeignKey(EngineerProfile, on_delete=models.CASCADE, related_name="projects")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    title = models.CharField(max_length=120)
    description = models.TextField(max_length=600)
    project_type = models.CharField(max_length=20, choices=Specialty.choices)
    year = models.IntegerField(validators=[MinValueValidator(1950), MaxValueValidator(2100)])
    city = models.ForeignKey(City, on_delete=models.PROTECT)
    approval_status = models.CharField(
        max_length=20, choices=ApprovalStatus.choices, default=ApprovalStatus.PENDING
    )
    reject_reason = models.TextField(null=True, blank=True)
    flags = ArrayField(models.CharField(max_length=32), default=list, blank=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True)
    is_demo = models.BooleanField(default=False)


class ProjectPhoto(TimeStampedModel):
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="photos")
    storage_key = models.CharField(max_length=255)
    width = models.IntegerField()
    height = models.IntegerField()
    d_hash = models.CharField(max_length=16)
    sort_order = models.IntegerField(default=0)


class HireRequest(TimeStampedModel):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ACCEPTED = "ACCEPTED", "Accepted"
        DECLINED = "DECLINED", "Declined"
        WITHDRAWN = "WITHDRAWN", "Withdrawn"
        EXPIRED = "EXPIRED", "Expired"
        IN_PROGRESS = "IN_PROGRESS", "In progress"
        COMPLETED = "COMPLETED", "Completed"
        CANCELLED = "CANCELLED", "Cancelled"

    client = models.ForeignKey(User, on_delete=models.CASCADE, related_name="sent_hire_requests")
    engineer = models.ForeignKey(
        EngineerProfile, on_delete=models.CASCADE, related_name="received_hire_requests"
    )
    project_type = models.CharField(max_length=20, choices=Specialty.choices)
    city = models.ForeignKey(City, on_delete=models.PROTECT)
    property_address = models.CharField(max_length=200)
    budget_min = models.IntegerField()
    budget_max = models.IntegerField()
    desired_start_date = models.DateField()
    description = models.TextField(max_length=1000)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    status_reason = models.TextField(null=True, blank=True)
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    client_confirmed_completion = models.BooleanField(default=False)
    engineer_confirmed_completion = models.BooleanField(default=False)
    is_demo = models.BooleanField(default=False)


class Message(TimeStampedModel):
    request = models.ForeignKey(HireRequest, on_delete=models.CASCADE, related_name="messages")
    sender = models.ForeignKey(User, on_delete=models.CASCADE)
    body = models.TextField(max_length=2000)


class Review(TimeStampedModel):
    class Visibility(models.TextChoices):
        VISIBLE = "VISIBLE", "Visible"
        HIDDEN = "HIDDEN", "Hidden"

    request = models.OneToOneField(HireRequest, on_delete=models.CASCADE, related_name="review")
    client = models.ForeignKey(User, on_delete=models.CASCADE, related_name="written_reviews")
    engineer = models.ForeignKey(EngineerProfile, on_delete=models.CASCADE, related_name="reviews")
    rating = models.IntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    text = models.TextField(max_length=1000, null=True, blank=True)
    visibility = models.CharField(
        max_length=16, choices=Visibility.choices, default=Visibility.VISIBLE
    )
    hidden_reason = models.TextField(null=True, blank=True)
    is_demo = models.BooleanField(default=False)


class ReviewReply(TimeStampedModel):
    review = models.OneToOneField(Review, on_delete=models.CASCADE, related_name="reply")
    engineer = models.ForeignKey(EngineerProfile, on_delete=models.CASCADE)
    text = models.TextField(max_length=1000)


class ReviewReport(TimeStampedModel):
    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        DISMISSED = "DISMISSED", "Dismissed"
        ACTIONED = "ACTIONED", "Actioned"

    review = models.ForeignKey(Review, on_delete=models.CASCADE, related_name="reports")
    reporter = models.ForeignKey(User, on_delete=models.CASCADE)
    reason = models.TextField(max_length=500)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.OPEN)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["review", "reporter"], name="uniq_review_reporter")
        ]


class GeocodeCache(TimeStampedModel):
    query_key = models.CharField(max_length=200, unique=True)
    latitude = models.FloatField()
    longitude = models.FloatField()
    display_name = models.CharField(max_length=255)


class AuditLog(TimeStampedModel):
    actor = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    action = models.CharField(max_length=64)
    target_type = models.CharField(max_length=64)
    target_id = models.CharField(max_length=64)
    reason = models.TextField(null=True, blank=True)
    details = models.JSONField(null=True, blank=True)
