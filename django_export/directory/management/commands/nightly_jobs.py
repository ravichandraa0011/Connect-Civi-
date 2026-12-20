from django.core.management.base import BaseCommand
from django.utils import timezone

from directory.models import AuditLog, EngineerProfile, HireRequest
from directory.services import recalculate_all_rankings, recalculate_engineer


class Command(BaseCommand):
    help = "Suspend expired licenses, expire stale pending requests, and recompute rankings."

    def handle(self, *args, **options):
        today = timezone.localdate()
        now = timezone.now()

        expired = EngineerProfile.objects.filter(
            verification_status=EngineerProfile.VerificationStatus.VERIFIED,
            license_expires_at__lt=today,
        )
        for prof in expired:
            prof.verification_status = EngineerProfile.VerificationStatus.SUSPENDED
            prof.is_published = False
            prof.save(update_fields=["verification_status", "is_published", "updated_at"])
            AuditLog.objects.create(
                actor=None,
                action="SYSTEM_SUSPEND_EXPIRED",
                target_type="EngineerProfile",
                target_id=prof.id,
                reason="License expiration date passed.",
            )

        HireRequest.objects.filter(
            status=HireRequest.Status.PENDING, expires_at__lt=now
        ).update(status=HireRequest.Status.EXPIRED, updated_at=now)

        for prof in EngineerProfile.objects.all():
            prof.score_yesterday = prof.score
            prof.save(update_fields=["score_yesterday"])
            recalculate_engineer(prof)

        recalculate_all_rankings()
        self.stdout.write("Nightly jobs completed.")
