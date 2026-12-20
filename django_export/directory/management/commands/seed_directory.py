from datetime import date, timedelta
from django.core.management.base import BaseCommand
from django.utils import timezone

from directory.models import (
    City,
    Country,
    EngineerProfile,
    Project,
    Region,
    User,
)
from directory.services import recalculate_all_rankings, recalculate_engineer


class Command(BaseCommand):
    help = "Seed demo geographic data and verified civil engineers."

    def handle(self, *args, **options):
        if Country.objects.exists():
            self.stdout.write("Demo data already seeded.")
            return

        us = Country.objects.create(name="United States", iso_code="US", slug="united-states")
        tx = Region.objects.create(country=us, name="Texas", slug="texas")
        austin = City.objects.create(
            region=tx, name="Austin", slug="austin", latitude=30.2672, longitude=-97.7431
        )

        eng_user = User.objects.create_user(
            email="elena.rodriguez.demo@example.com",
            role=User.Role.ENGINEER,
            full_name="Elena Rodriguez",
            email_verified_at=timezone.now(),
            is_demo=True,
        )
        profile = EngineerProfile.objects.create(
            user=eng_user,
            slug="elena-rodriguez",
            headline="Structural and residential foundation specialist",
            years_experience=14,
            specialties=["RESIDENTIAL", "STRUCTURAL"],
            primary_city=austin,
            public_latitude=austin.latitude,
            public_longitude=austin.longitude,
            license_number="TX-PE-94812",
            license_authority="Texas Board of Professional Engineers",
            license_region=tx,
            license_expires_at=date.today() + timedelta(days=730),
            verification_status=EngineerProfile.VerificationStatus.VERIFIED,
            verified_at=timezone.now(),
            is_demo=True,
        )
        Project.objects.create(
            engineer=profile,
            kind=Project.Kind.BUILT,
            title="Barton Creek hillside residence",
            description="Reinforced concrete pier-and-beam foundation overlooking Barton Creek.",
            project_type="RESIDENTIAL",
            year=2024,
            city=austin,
            approval_status=Project.ApprovalStatus.APPROVED,
            approved_at=timezone.now(),
            is_demo=True,
        )
        recalculate_engineer(profile)
        recalculate_all_rankings()
        self.stdout.write("Seeded demo Civil Engineer Directory data.")
