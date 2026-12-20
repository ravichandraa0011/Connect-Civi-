from django.test import SimpleTestCase
from directory.models import EngineerProfile
from directory.services import compute_is_published


class PublishingGateTests(SimpleTestCase):
    def test_requires_verified_not_suspended_and_project_threshold(self):
        self.assertTrue(
            compute_is_published(EngineerProfile.VerificationStatus.VERIFIED, False, 1, 0)
        )
        self.assertTrue(
            compute_is_published(EngineerProfile.VerificationStatus.VERIFIED, False, 0, 5)
        )
        self.assertFalse(
            compute_is_published(EngineerProfile.VerificationStatus.VERIFIED, False, 0, 4)
        )
        self.assertFalse(
            compute_is_published(EngineerProfile.VerificationStatus.PENDING, False, 2, 0)
        )
        self.assertFalse(
            compute_is_published(EngineerProfile.VerificationStatus.VERIFIED, True, 2, 0)
        )
