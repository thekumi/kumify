from datetime import UTC, datetime, timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import override_settings
from rest_framework.test import APITestCase

from .models import GPSPoint, GPSToken, GPSTrack

NAME = {"v": 1, "fields": {"name": {"ct": "x", "iv": "y"}}}


class GPSApiTests(APITestCase):
    def setUp(self):
        self.host = settings.ALLOWED_HOSTS[0]
        User = get_user_model()
        self.user = User.objects.create_user(username="walker", password="x")
        self.other = User.objects.create_user(username="other", password="x")
        self.client.force_authenticate(user=self.user)
        self.track = GPSTrack.objects.create(user=self.user, encrypted_payload=NAME)
        self.token = GPSToken.objects.create(track=self.track, write=True)
        self.foreign = GPSTrack.objects.create(user=self.other)

    def call(self, method, url, data=None):
        return getattr(self.client, method)(
            url, data, format="json", HTTP_HOST=self.host
        )

    def point(self, when, track=None, **extra):
        return GPSPoint.objects.create(
            track=track or self.track,
            token=self.token,
            timestamp=when,
            encrypted_payload={"v": 2},
            **extra,
        )

    def test_tracks_are_listed_per_user_with_point_stats(self):
        t0 = datetime(2026, 12, 1, 8, tzinfo=UTC)
        self.point(t0)
        self.point(t0 + timedelta(hours=2))
        self.point(t0, track=self.foreign)
        rows = self.call("get", "/api/gps/tracks/").json()
        self.assertEqual([r["id"] for r in rows], [str(self.track.id)])
        self.assertEqual(rows[0]["point_count"], 2)
        self.assertEqual(rows[0]["encrypted_payload"], NAME)
        self.assertEqual(datetime.fromisoformat(rows[0]["first_point_at"]), t0)
        self.assertEqual(
            datetime.fromisoformat(rows[0]["last_point_at"]), t0 + timedelta(hours=2)
        )

    def test_create_rename_and_delete_a_track(self):
        res = self.call("post", "/api/gps/tracks/", {"encrypted_payload": NAME})
        self.assertEqual(res.status_code, 201)
        created = GPSTrack.objects.get(pk=res.json()["id"])
        self.assertEqual(created.user, self.user)
        self.assertEqual(res.json()["point_count"], 0)

        renamed = {"v": 1, "fields": {"name": {"ct": "z", "iv": "y"}}}
        res = self.call(
            "patch", f"/api/gps/tracks/{created.id}/", {"encrypted_payload": renamed}
        )
        self.assertEqual(res.status_code, 200)
        created.refresh_from_db()
        self.assertEqual(created.encrypted_payload, renamed)

        self.point(datetime.now(UTC), track=created)
        self.assertEqual(
            self.call("delete", f"/api/gps/tracks/{created.id}/").status_code, 204
        )
        self.assertFalse(GPSPoint.objects.filter(track_id=created.id).exists())

    def test_other_users_tracks_are_not_reachable(self):
        base = f"/api/gps/tracks/{self.foreign.id}/"
        for method, url in (
            ("get", base),
            ("delete", base),
            ("get", base + "tokens/"),
            ("post", base + "tokens/"),
            ("get", base + "points/"),
        ):
            with self.subTest(method=method, url=url):
                self.assertEqual(self.call(method, url, {}).status_code, 404)
        self.assertTrue(GPSTrack.objects.filter(pk=self.foreign.id).exists())

    def test_new_tokens_can_only_write(self):
        res = self.call(
            "post",
            f"/api/gps/tracks/{self.track.id}/tokens/",
            {"encrypted_payload": NAME, "read": True, "history": True},
        )
        self.assertEqual(res.status_code, 201)
        token = GPSToken.objects.get(pk=res.json()["id"])
        self.assertEqual((token.write, token.read, token.history), (True, False, False))
        self.assertEqual(res.json()["token"], str(token.token))
        self.assertEqual(token.track, self.track)

    def test_tokens_list_usage_and_can_be_deleted(self):
        self.point(datetime(2026, 12, 2, tzinfo=UTC))
        rows = self.call("get", f"/api/gps/tracks/{self.track.id}/tokens/").json()
        self.assertEqual(rows[0]["point_count"], 1)
        url = f"/api/gps/tracks/{self.track.id}/tokens/{self.token.id}/"
        self.assertEqual(self.call("delete", url).status_code, 204)
        self.assertFalse(GPSToken.objects.filter(pk=self.token.id).exists())
        # Points stay, without their token
        self.assertEqual(GPSPoint.objects.get().token, None)

    def test_tokens_of_another_track_cannot_be_deleted(self):
        foreign_token = GPSToken.objects.create(track=self.foreign, write=True)
        url = f"/api/gps/tracks/{self.track.id}/tokens/{foreign_token.id}/"
        self.assertEqual(self.call("delete", url).status_code, 404)
        self.assertTrue(GPSToken.objects.filter(pk=foreign_token.id).exists())

    def test_points_are_returned_for_a_time_range(self):
        day = datetime(2026, 12, 5, tzinfo=UTC)
        before = self.point(day - timedelta(minutes=1))
        inside = self.point(day + timedelta(hours=3), battery=55, accuracy=8)
        after = self.point(day + timedelta(days=1))
        url = f"/api/gps/tracks/{self.track.id}/points/"
        res = self.client.get(
            url,
            {"from": day.isoformat(), "to": (day + timedelta(days=1)).isoformat()},
            HTTP_HOST=self.host,
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual([p["id"] for p in data["points"]], [inside.id])
        self.assertEqual(data["points"][0]["battery"], 55)
        self.assertEqual(data["points"][0]["encrypted_payload"], {"v": 2})
        self.assertFalse(data["truncated"])
        all_ids = [p["id"] for p in self.call("get", url).json()["points"]]
        self.assertEqual(all_ids, [before.id, inside.id, after.id])

    def test_bad_ranges_are_rejected(self):
        url = f"/api/gps/tracks/{self.track.id}/points/"
        for params in ({"from": "yesterday"}, {"to": "2026-12-05T00:00:00"}):
            with self.subTest(params=params):
                res = self.client.get(url, params, HTTP_HOST=self.host)
                self.assertEqual(res.status_code, 400)

    def test_map_config_defaults_to_no_tiles(self):
        self.assertIsNone(self.call("get", "/api/gps/config/").json()["tile_url"])
        with override_settings(
            GPS_TILE_URL="https://tiles.example.org/{z}/{x}/{y}.png",
            GPS_TILE_ATTRIBUTION="OSM",
        ):
            data = self.call("get", "/api/gps/config/").json()
        self.assertEqual(data["tile_url"], "https://tiles.example.org/{z}/{x}/{y}.png")
        self.assertEqual(data["tile_attribution"], "OSM")

    def test_gps_module_is_hidden_until_turned_on(self):
        modules = self.call("get", "/api/modules/").json()
        gps = next(m for m in modules if m["slug"] == "gps")
        self.assertEqual((gps["nav_path"], gps["visible"]), ("/gps", False))
