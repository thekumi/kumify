from django.conf import settings
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from moodyduck.common.models import DeletionLog
from moodyduck.mood.models import Letter


class LetterApiTests(APITestCase):
    def setUp(self):
        self.host = settings.ALLOWED_HOSTS[0]
        User = get_user_model()
        self.user = User.objects.create_user(username="writer", password="x")
        self.other = User.objects.create_user(username="other", password="x")
        self.client.force_authenticate(user=self.user)

    def test_letters_are_private_synced_and_logged_on_delete(self):
        payload = {"v": 1, "fields": {"text": {"ct": "x", "iv": "y"}}}
        res = self.client.post(
            reverse("letter-list"),
            {"encrypted_payload": payload},
            format="json",
            HTTP_HOST=self.host,
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        letter_id = res.json()["id"]
        Letter.objects.create(user=self.other, encrypted_payload=payload)

        res = self.client.get(reverse("letter-list"), HTTP_HOST=self.host)
        data = res.json()
        rows = data.get("results", data)
        self.assertEqual([r["id"] for r in rows], [letter_id])
        self.assertIn("updated_at", rows[0])

        manifest = self.client.get(reverse("sync-manifest"), HTTP_HOST=self.host).json()
        self.assertEqual([row[0] for row in manifest["stores"]["letters"]], [letter_id])

        self.client.delete(
            reverse("letter-detail", args=[letter_id]), HTTP_HOST=self.host
        )
        self.assertTrue(
            DeletionLog.objects.filter(
                user=self.user, resource_type="letters", resource_id=str(letter_id)
            ).exists()
        )
