import tempfile
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from moodyduck.common.models import DeletionLog
from moodyduck.common.sync import SYNC_TIME_HEADER, format_dt
from moodyduck.dreams.models import Dream, DreamMedia
from moodyduck.friends.models import Person
from moodyduck.health.models import HealthLog, HealthParameter, HealthRecord
from moodyduck.mood.models import (
    Activity,
    ActivityCategory,
    Status,
    StatusActivity,
    StatusMedia,
)
from moodyduck.planner.models import Task, TaskList


class SyncApiTests(APITestCase):
    def setUp(self):
        self.host = settings.ALLOWED_HOSTS[0]
        self.user = get_user_model().objects.create_user(
            username="sync-user", password="secret"
        )
        self.other_user = get_user_model().objects.create_user(
            username="sync-other", password="secret"
        )
        self.client.force_authenticate(user=self.user)

    def get(self, url, **params):
        return self.client.get(url, params, HTTP_HOST=self.host)

    def age(self, obj, minutes=10):
        type(obj).objects.filter(pk=obj.pk).update(
            updated_at=timezone.now() - timedelta(minutes=minutes)
        )

    def ids(self, response):
        data = response.json()
        return [row["id"] for row in data.get("results", data)]

    def since(self, minutes=5):
        return (timezone.now() - timedelta(minutes=minutes)).isoformat()

    def test_list_reports_server_time_cursor(self):
        before = timezone.now()
        response = self.get(reverse("friend-list"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        cursor = timezone.datetime.fromisoformat(response[SYNC_TIME_HEADER])
        self.assertGreaterEqual(cursor, before)

    def test_since_filter_on_previously_unfiltered_resources(self):
        old = Person.objects.create(user=self.user, encrypted_payload={"a": 1})
        new = Person.objects.create(user=self.user, encrypted_payload={"a": 2})
        self.age(old)

        response = self.get(reverse("friend-list"), since=self.since())
        ids = self.ids(response)
        self.assertEqual(ids, [new.pk])
        self.assertIn("updated_at", response.json()["results"][0])

        task_list = TaskList.objects.create(user=self.user)
        old_task = Task.objects.create(task_list=task_list)
        new_task = Task.objects.create(task_list=task_list)
        self.age(old_task)
        response = self.get(reverse("task-list"), since=self.since())
        ids = self.ids(response)
        self.assertEqual(ids, [str(new_task.pk)])

    def test_ids_filter(self):
        a = Person.objects.create(user=self.user)
        Person.objects.create(user=self.user)
        foreign = Person.objects.create(user=self.other_user)

        response = self.get(reverse("friend-list"), ids=f"{a.pk},{foreign.pk}")
        self.assertEqual(self.ids(response), [a.pk])

        response = self.get(reverse("friend-list"), ids="not-a-number")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self.ids(response), [])

        response = self.get(reverse("task-list"), ids="not-a-uuid")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self.ids(response), [])

    def test_task_deletion_is_logged_with_uuid(self):
        task_list = TaskList.objects.create(user=self.user)
        task = Task.objects.create(task_list=task_list)
        task_id = str(task.pk)
        person = Person.objects.create(user=self.user)
        person_id = person.pk

        task_list.delete()
        person.delete()

        response = self.get(reverse("sync-deletions"), since=self.since())
        self.assertIn(SYNC_TIME_HEADER, response)
        rows = {(d["resource_type"], d["resource_id"]) for d in response.json()}
        self.assertIn(("tasks", task_id), rows)
        self.assertIn(("people", person_id), rows)
        self.assertEqual(
            DeletionLog.objects.filter(user=self.other_user).count(),
            0,
        )

    def test_status_attachment_and_activity_changes_bump_status(self):
        entry = Status.objects.create(user=self.user)
        self.age(entry)
        self.client.post(
            reverse("status-attachments", args=[entry.pk]),
            {"file": SimpleUploadedFile("a.txt", b"x", content_type="text/plain")},
            format="multipart",
            HTTP_HOST=self.host,
        )
        response = self.get(reverse("status-list"), since=self.since())
        self.assertEqual(self.ids(response), [entry.pk])

        activity = Activity.objects.create(user=self.user)
        StatusActivity.objects.create(status=entry, activity=activity)
        self.age(entry)
        activity.delete()
        entry.refresh_from_db()
        self.assertGreater(entry.updated_at, timezone.now() - timedelta(minutes=1))

    def test_replacing_an_attachment_file_bumps_its_entry(self):
        # Staging replaces a plaintext file with its encrypted version under a
        # new path; other devices only see that if the entry is bumped.
        payload = '{"v": 2, "iv": "a", "meta_iv": "b", "meta_ct": "c"}'
        with tempfile.TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            entry = Status.objects.create(user=self.user)
            media = StatusMedia(status=entry)
            media.file.save("usermedia/1/old", ContentFile(b"plain"), save=False)
            media.save()
            dream = Dream.objects.create(user=self.user, type=Dream.DreamTypes.NIGHT)
            dream_media = DreamMedia(dream=dream)
            dream_media.media.save(
                "usermedia/1/old-d", ContentFile(b"plain"), save=False
            )
            dream_media.save()
            self.age(entry)
            self.age(dream)

            for url, list_name, pk in (
                (reverse("media-status", args=[media.pk]), "status-list", entry.pk),
                (reverse("media-dream", args=[dream_media.pk]), "dream-list", dream.pk),
            ):
                with self.subTest(list_name=list_name):
                    res = self.client.patch(
                        url,
                        {
                            "file": SimpleUploadedFile("enc", b"ciphertext"),
                            "encrypted_payload": payload,
                        },
                        format="multipart",
                        HTTP_HOST=self.host,
                    )
                    self.assertEqual(res.status_code, status.HTTP_200_OK)
                    synced = self.get(reverse(list_name), since=self.since()).json()
                    rows = synced.get("results", synced)
                    self.assertEqual([r["id"] for r in rows], [pk])
                    (attachment,) = rows[0]["attachments"]
                    self.assertNotIn("/old", attachment["url"])
                    self.assertEqual(attachment["encrypted_payload"]["v"], 2)

    def test_category_deletion_bumps_activities(self):
        category = ActivityCategory.objects.create(user=self.user)
        activity = Activity.objects.create(user=self.user, category=category)
        self.age(activity)
        category.delete()
        response = self.get(
            reverse("activity-list"), since=self.since(), include_hidden="true"
        )
        self.assertEqual(self.ids(response), [activity.pk])

    def test_health_record_change_bumps_log(self):
        param = HealthParameter.objects.create(user=self.user)
        log = HealthLog.objects.create(user=self.user)
        self.age(log)
        HealthRecord.objects.create(log=log, parameter=param)
        log.refresh_from_db()
        self.assertGreater(log.updated_at, timezone.now() - timedelta(minutes=1))

    def test_manifest_matches_serialized_updated_at(self):
        person = Person.objects.create(user=self.user)
        Person.objects.create(user=self.other_user)
        task_list = TaskList.objects.create(user=self.user)
        task = Task.objects.create(task_list=task_list)

        response = self.get(reverse("sync-manifest"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        stores = response.json()["stores"]
        self.assertEqual(stores["people"], [[person.pk, format_dt(person.updated_at)]])
        self.assertEqual(stores["tasks"], [[str(task.pk), format_dt(task.updated_at)]])

        detail = self.get(reverse("friend-detail", args=[person.pk])).json()
        self.assertEqual(detail["updated_at"], stores["people"][0][1])

    def test_staging_update_bumps_updated_at(self):
        person = Person.objects.create(user=self.user, name="Plain")
        self.age(person)
        self.client.patch(
            reverse("staging"),
            {"people": [{"id": person.pk, "encrypted_payload": {"ct": "x"}}]},
            format="json",
            HTTP_HOST=self.host,
        )
        person.refresh_from_db()
        self.assertGreater(person.updated_at, timezone.now() - timedelta(minutes=1))
