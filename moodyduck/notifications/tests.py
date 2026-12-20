from datetime import datetime
from unittest import mock

from django.conf import settings
from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from moodyduck.mood.models import Status

from .models import NotificationSettings, UnifiedPushSubscription
from .tasks import send_year_review_reminders


def _at(year, month, day):
    return datetime(year, month, day, 10, 0, tzinfo=timezone.get_current_timezone())


class YearReviewReminderTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="reviewer", password="x")
        UnifiedPushSubscription.objects.create(
            user=self.user, endpoint="https://push.example/1"
        )
        Status.objects.create(user=self.user, timestamp=_at(2026, 3, 1))

    def run_on(self, when):
        with (
            mock.patch(
                "moodyduck.notifications.tasks.timezone.localtime", return_value=when
            ),
            mock.patch("moodyduck.notifications.tasks.send_push_to_user") as push,
        ):
            sent = send_year_review_reminders()
        return sent, push

    def test_sends_once_in_december_window(self):
        sent, push = self.run_on(_at(2026, 12, 1))
        self.assertEqual(sent, 1)
        payload = push.call_args.args[1]
        self.assertEqual(payload["kind"], "year_review")
        self.assertEqual(payload["url"], "/journal/history/year/2026/story")

        sent, push = self.run_on(_at(2026, 12, 2))
        self.assertEqual(sent, 0)
        push.assert_not_called()

    def test_outside_window_does_nothing(self):
        for when in (_at(2026, 11, 30), _at(2026, 12, 8)):
            sent, push = self.run_on(when)
            self.assertEqual(sent, 0)
            push.assert_not_called()

    def test_respects_opt_out(self):
        NotificationSettings.objects.create(user=self.user, year_review_reminder=False)
        sent, _ = self.run_on(_at(2026, 12, 1))
        self.assertEqual(sent, 0)

    def test_skips_users_without_entries_this_year(self):
        Status.objects.filter(user=self.user).update(timestamp=_at(2025, 6, 1))
        sent, _ = self.run_on(_at(2026, 12, 1))
        self.assertEqual(sent, 0)

    def test_skips_users_without_push(self):
        UnifiedPushSubscription.objects.filter(user=self.user).delete()
        sent, _ = self.run_on(_at(2026, 12, 1))
        self.assertEqual(sent, 0)


class YearReviewSettingsTests(APITestCase):
    def setUp(self):
        self.host = settings.ALLOWED_HOSTS[0]
        self.user = get_user_model().objects.create_user(
            username="settings", password="x"
        )
        self.client.force_authenticate(user=self.user)

    def test_settings_expose_year_review_toggle(self):
        url = reverse("notification-settings")
        res = self.client.patch(
            url, {"year_review_reminder": False}, format="json", HTTP_HOST=self.host
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.json()["year_review_reminder"])
