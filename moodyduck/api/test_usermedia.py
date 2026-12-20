import tempfile

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.test import override_settings
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from moodyduck.dreams.models import Dream, DreamMedia
from moodyduck.mood.models import Status, StatusMedia


class UserMediaTests(APITestCase):
    """Uploaded files are only served to the user who owns them."""

    def setUp(self):
        self.media_root = tempfile.TemporaryDirectory()
        self.addCleanup(self.media_root.cleanup)
        override = override_settings(MEDIA_ROOT=self.media_root.name)
        override.enable()
        self.addCleanup(override.disable)

        self.host = settings.ALLOWED_HOSTS[0]
        User = get_user_model()
        self.owner = User.objects.create_user(username="owner", password="x")
        self.other = User.objects.create_user(username="other", password="x")

        status = Status.objects.create(user=self.owner)
        self.status_media = StatusMedia.objects.create(
            status=status, file=self.store("abc", b"status bytes")
        )
        dream = Dream.objects.create(user=self.owner, type=Dream.DreamTypes.NIGHT)
        self.dream_media = DreamMedia.objects.create(
            dream=dream, media=self.store("def", b"dream bytes")
        )

    def store(self, name, content):
        return default_storage.save(
            f"usermedia/{self.owner.id}/{name}", ContentFile(content)
        )

    def get(self, url, user=None, **extra):
        if user:
            token, _ = Token.objects.get_or_create(user=user)
            extra["HTTP_AUTHORIZATION"] = f"Token {token.key}"
        return self.client.get(url, HTTP_HOST=self.host, **extra)

    def body(self, res):
        return b"".join(res.streaming_content)

    def test_owner_gets_status_and_dream_files(self):
        res = self.get(self.status_media.file.url, self.owner)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.body(res), b"status bytes")

        res = self.get(self.dream_media.media.url, self.owner)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.body(res), b"dream bytes")

    def test_anonymous_request_is_refused(self):
        res = self.get(self.status_media.file.url)
        self.assertIn(res.status_code, (401, 403))
        self.assertNotIn(b"status bytes", res.content)

    def test_other_user_gets_404(self):
        for url in (self.status_media.file.url, self.dream_media.media.url):
            with self.subTest(url=url):
                self.assertEqual(self.get(url, self.other).status_code, 404)

    def test_files_without_an_attachment_record_are_not_served(self):
        # Present on disk under the owner's folder, but not an attachment
        self.store("orphan", b"orphan")
        res = self.get(f"/usermedia/{self.owner.id}/orphan", self.owner)
        self.assertEqual(res.status_code, 404)

    def test_path_traversal_is_not_served(self):
        for path in ("../settings.ini", f"{self.owner.id}/../../settings.ini"):
            with self.subTest(path=path):
                res = self.get(f"/usermedia/{path}", self.owner)
                self.assertEqual(res.status_code, 404)

    def test_response_is_a_download_that_does_not_render(self):
        res = self.get(self.status_media.file.url, self.owner)
        self.assertEqual(res["Content-Disposition"], "attachment")
        self.assertEqual(res["X-Content-Type-Options"], "nosniff")
        self.assertIn("sandbox", res["Content-Security-Policy"])
        self.assertEqual(res["Content-Type"], "application/octet-stream")

    @override_settings(MEDIA_ACCEL_REDIRECT=True)
    def test_accel_redirect_hands_the_file_to_the_proxy(self):
        res = self.get(self.status_media.file.url, self.owner)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res["X-Accel-Redirect"], f"/usermedia/{self.owner.id}/abc")
        self.assertEqual(res.content, b"")

        res = self.get(self.status_media.file.url, self.other)
        self.assertEqual(res.status_code, 404)
        self.assertFalse(res.has_header("X-Accel-Redirect"))

    @override_settings(MEDIA_ACCEL_REDIRECT=True)
    def test_names_that_leave_usermedia_are_never_handed_off(self):
        # Storage refuses such names, so write one straight to the database,
        # as a hand-edited row or a future bug might.
        for bad in (
            f"usermedia/{self.owner.id}/../../db.sqlite3",
            "usermedia/../db.sqlite3",
            f"usermedia/{self.owner.id}//abc",
        ):
            with self.subTest(name=bad):
                StatusMedia.objects.filter(pk=self.status_media.pk).update(file=bad)
                res = self.get("/" + bad, self.owner)
                self.assertEqual(res.status_code, 404)
                self.assertFalse(res.has_header("X-Accel-Redirect"))
