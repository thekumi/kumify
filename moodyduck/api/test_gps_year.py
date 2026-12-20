from datetime import datetime, timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from moodyduck.gpslog.models import GPSPoint, GPSTrack


class GPSYearPointsTests(APITestCase):
    def setUp(self):
        self.host = settings.ALLOWED_HOSTS[0]
        User = get_user_model()
        self.user = User.objects.create_user(username="walker", password="x")
        other = User.objects.create_user(username="stranger", password="x")
        self.client.force_authenticate(user=self.user)
        self.track = GPSTrack.objects.create(user=self.user)
        self.other_track = GPSTrack.objects.create(user=other)
        self.start = datetime(2026, 5, 1, 8, 0, tzinfo=timezone.get_current_timezone())

    def add(self, track, minutes, accuracy=None):
        return GPSPoint.objects.create(
            track=track,
            timestamp=self.start + timedelta(minutes=minutes),
            accuracy=accuracy,
            # Real points have null coordinates once encrypted, but the test
            # schema (SQLite) still has these columns NOT NULL.
            latitude=0.0,
            longitude=0.0,
            encrypted_payload={"v": 2, "epk": "x", "iv": "y", "wrapped": "z"},
        )

    def get(self, **params):
        return self.client.get(reverse("gps-year-points"), params, HTTP_HOST=self.host)

    def test_thins_by_time_and_hides_other_users(self):
        for m in range(60):  # one point a minute for an hour
            self.add(self.track, m)
        self.add(self.track, 61, accuracy=500)  # too imprecise
        self.add(self.other_track, 3)
        res = self.get(year=2026)
        self.assertEqual(res.status_code, 200)
        pts = res.json()["points"]
        self.assertEqual(len(pts), 12)  # every 5 minutes: 0, 5, ..., 55
        self.assertTrue(all(p["track"] == str(self.track.pk) for p in pts))
        self.assertIn("encrypted_payload", pts[0])

    def test_year_filter_and_validation(self):
        self.add(self.track, 0)
        self.assertEqual(self.get(year=2025).json()["points"], [])
        self.assertEqual(self.get().status_code, 400)
