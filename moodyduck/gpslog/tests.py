import base64
import json
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from cryptography.hazmat.primitives.asymmetric.ec import (
    ECDH,
    SECP256R1,
    generate_private_key,
)
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    PublicFormat,
    load_der_public_key,
)
from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import Client, SimpleTestCase, TestCase
from django.urls import reverse
from django.utils import timezone

from moodyduck.keystore.models import UserKeyPair

from .models import GPSPoint, GPSToken, GPSTrack
from .views import parse_tst


class ParseTstTests(SimpleTestCase):
    """`tst` is the point time in Unix seconds, as logger apps send it (MD-16)."""

    def test_unix_seconds_become_an_aware_utc_datetime(self):
        self.assertEqual(
            parse_tst("1766233200"), datetime(2025, 12, 20, 12, 20, tzinfo=UTC)
        )
        self.assertEqual(
            parse_tst(1766233200.5),
            datetime(2025, 12, 20, 12, 20, 0, 500000, tzinfo=UTC),
        )

    def test_unusable_values_give_none(self):
        for value in (None, "", "not-a-number", "nan", "inf", "1e20", "-1e20"):
            with self.subTest(value=value):
                self.assertIsNone(parse_tst(value))


class GPSIngestTests(TestCase):
    """Logger apps send points as query parameters, optionally with `tst`."""

    def setUp(self):
        self.host = settings.ALLOWED_HOSTS[0]
        user = get_user_model().objects.create_user(username="walker", password="x")
        self.private_key = generate_private_key(SECP256R1())
        public_key = self.private_key.public_key().public_bytes(
            Encoding.DER, PublicFormat.SubjectPublicKeyInfo
        )
        UserKeyPair.objects.create(
            user=user,
            public_key=base64.b64encode(public_key).decode(),
            encrypted_private_key="{}",
        )
        self.track = GPSTrack.objects.create(user=user)
        self.token = GPSToken.objects.create(track=self.track, write=True)

    def ingest(self, **params):
        url = reverse("gpslog:gpslog", args=[self.track.id, self.token.token])
        return self.client.get(
            url, {"lat": "48.2", "lon": "16.37", **params}, HTTP_HOST=self.host
        )

    def test_tst_sets_the_point_time(self):
        tst = 1766233200  # 2025-12-20 12:20:00 UTC
        res = self.ingest(tst=str(tst))
        self.assertEqual(res.status_code, 201)
        point = GPSPoint.objects.get()
        self.assertEqual(point.timestamp, datetime.fromtimestamp(tst, tz=UTC))

    def test_fractional_tst_is_accepted(self):
        res = self.ingest(tst="1766233200.5")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(
            GPSPoint.objects.get().timestamp,
            datetime(2025, 12, 20, 12, 20, 0, 500000, tzinfo=UTC),
        )

    def test_without_tst_the_current_time_is_used(self):
        res = self.ingest()
        self.assertEqual(res.status_code, 201)
        self.assertLess(
            abs(GPSPoint.objects.get().timestamp - timezone.now()), timedelta(minutes=1)
        )

    def test_unusable_tst_falls_back_to_the_current_time(self):
        for tst in ("not-a-number", "", "1e20", "nan", "-1e20"):
            with self.subTest(tst=tst):
                GPSPoint.objects.all().delete()
                res = self.ingest(tst=tst)
                self.assertEqual(res.status_code, 201)
                self.assertLess(
                    abs(GPSPoint.objects.get().timestamp - timezone.now()),
                    timedelta(minutes=1),
                )

    def decrypt(self, point):
        ep = point.encrypted_payload
        epk = load_der_public_key(base64.b64decode(ep["epk"]))
        secret = self.private_key.exchange(ECDH(), epk)
        plain = AESGCM(secret).decrypt(
            base64.b64decode(ep["iv"]), base64.b64decode(ep["wrapped"]), None
        )
        return json.loads(plain)

    def test_coordinates_and_telemetry_are_stored(self):
        res = self.ingest(alt="210.5", spd="1.5", dir="", batt="80", acc="12", sat="7")
        self.assertEqual(res.status_code, 201)
        point = GPSPoint.objects.get()
        self.assertIsNone(point.latitude)  # only in the encrypted payload
        self.assertEqual(
            self.decrypt(point),
            {"latitude": 48.2, "longitude": 16.37, "altitude": 210.5, "speed": 1.5},
        )
        self.assertEqual((point.battery, point.accuracy, point.satellites), (80, 12, 7))

    def test_post_works_without_a_csrf_token(self):
        client = Client(enforce_csrf_checks=True)
        url = reverse("gpslog:gpslog", args=[self.track.id, self.token.token])
        res = client.post(url, {"lat": "1", "lon": "2"}, HTTP_HOST=self.host)
        self.assertEqual(res.status_code, 201)

    def test_bad_coordinates_are_rejected(self):
        for params in ({"lat": "abc"}, {"lat": "91"}, {"lon": "-181"}, {"lat": "nan"}):
            with self.subTest(params=params):
                self.assertEqual(self.ingest(**params).status_code, 400)
        self.assertFalse(GPSPoint.objects.exists())

    def test_malformed_telemetry_is_dropped(self):
        res = self.ingest(batt="full", acc="inf", sat="7.9", alt="high")
        self.assertEqual(res.status_code, 201)
        point = GPSPoint.objects.get()
        self.assertEqual(
            (point.battery, point.accuracy, point.satellites), (None, None, 7)
        )
        self.assertNotIn("altitude", self.decrypt(point))

    def test_tokens_without_write_and_unknown_tokens_are_refused(self):
        self.token.write = False
        self.token.save()
        self.assertEqual(self.ingest().status_code, 403)
        url = reverse("gpslog:gpslog", args=[self.track.id, uuid4()])
        self.assertEqual(self.client.get(url, HTTP_HOST=self.host).status_code, 404)
