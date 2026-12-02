from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APITestCase

from moodyduck.mood.models import Status

from .idempotency import IDEMPOTENCY_HEADER, REPLAYED_HEADER
from .models import IdempotencyKey

PAYLOAD = {"v": 1, "fields": {"title": {"ct": "Y3Q=", "iv": "aXY="}}}


class IdempotentCreateTests(APITestCase):
    def setUp(self):
        self.host = settings.ALLOWED_HOSTS[0]
        self.user = get_user_model().objects.create_user(
            username="idem-user", password="secret"
        )
        self.client.force_authenticate(user=self.user)

    def post(self, url, key=None, data=None):
        headers = {IDEMPOTENCY_HEADER: key} if key else {}
        return self.client.post(
            url,
            data if data is not None else {"encrypted_payload": PAYLOAD},
            format="json",
            HTTP_HOST=self.host,
            headers=headers,
        )

    def test_retry_with_same_key_returns_the_first_object(self):
        first = self.post("/api/statuses/", key="k1")
        second = self.post("/api/statuses/", key="k1")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.content)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED, second.content)
        self.assertEqual(first.json()["id"], second.json()["id"])
        self.assertEqual(second[REPLAYED_HEADER], "true")
        self.assertNotIn(REPLAYED_HEADER, first)
        self.assertEqual(Status.objects.filter(user=self.user).count(), 1)

    def test_different_keys_create_separate_objects(self):
        self.post("/api/statuses/", key="k1")
        self.post("/api/statuses/", key="k2")
        self.assertEqual(Status.objects.filter(user=self.user).count(), 2)

    def test_without_key_behaves_as_before(self):
        self.post("/api/statuses/")
        self.post("/api/statuses/")
        self.assertEqual(Status.objects.filter(user=self.user).count(), 2)
        self.assertFalse(IdempotencyKey.objects.exists())

    def test_works_on_viewsets_with_their_own_perform_create(self):
        first = self.post("/api/moods/", key="m1")
        second = self.post("/api/moods/", key="m1")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.content)
        self.assertEqual(first.json()["id"], second.json()["id"])

    def test_retry_after_delete_does_not_recreate(self):
        created = self.post("/api/statuses/", key="k1").json()
        self.client.delete(f"/api/statuses/{created['id']}/", HTTP_HOST=self.host)
        retry = self.post("/api/statuses/", key="k1")
        self.assertEqual(retry.status_code, status.HTTP_410_GONE)
        self.assertFalse(Status.objects.filter(user=self.user).exists())

    def test_key_reused_on_another_endpoint_is_rejected(self):
        self.post("/api/statuses/", key="k1")
        res = self.post("/api/dreams/", key="k1")
        self.assertEqual(res.status_code, status.HTTP_422_UNPROCESSABLE_ENTITY)

    def test_keys_are_scoped_per_user(self):
        mine = self.post("/api/statuses/", key="shared").json()
        other = get_user_model().objects.create_user(username="other", password="x")
        self.client.force_authenticate(user=other)
        theirs = self.post("/api/statuses/", key="shared")
        self.assertEqual(theirs.status_code, status.HTTP_201_CREATED)
        self.assertNotEqual(theirs.json()["id"], mine["id"])

    def test_failed_validation_records_no_key(self):
        res = self.post("/api/statuses/", key="bad", data={"timestamp": "not a date"})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(IdempotencyKey.objects.exists())

    def test_overlong_key_is_rejected(self):
        res = self.post("/api/statuses/", key="x" * 65)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
