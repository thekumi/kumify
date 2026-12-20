"""The SPA's backup import re-creates records by POSTing what the list
endpoints returned, minus server-managed fields, with references remapped.
These tests check that each create endpoint accepts that shape."""

from django.conf import settings
from django.contrib.auth import get_user_model
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.test import APITestCase

PAYLOAD = {"v": 1, "iv": "aXY=", "ct": "Y3Q="}
SERVER_FIELDS = ("id", "encrypted_payload", "updated_at", "user")


def import_body(row, *extra_skip, **overrides):
    body = {k: v for k, v in row.items() if k not in SERVER_FIELDS + tuple(extra_skip)}
    body.update(overrides)
    body["encrypted_payload"] = PAYLOAD
    return body


class BackupImportShapeTests(APITestCase):
    def setUp(self):
        self.host = settings.ALLOWED_HOSTS[0]
        self.user = get_user_model().objects.create_user(
            username="backup-user", password="secret"
        )
        self.client.force_authenticate(user=self.user)

    def post(self, url, data):
        res = self.client.post(url, data, format="json", HTTP_HOST=self.host)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.content)
        return res.json()

    def list(self, url):
        data = self.client.get(url, HTTP_HOST=self.host).json()
        return data.get("results", data)

    def roundtrip(self, url, *extra_skip, **overrides):
        """Re-create the first listed record the way the importer would."""
        row = self.list(url)[0]
        return self.post(url, import_body(row, *extra_skip, **overrides))

    def test_cbt_record_without_legacy_emotions(self):
        self.post(
            "/api/cbt/records/", {"complete": False, "encrypted_payload": PAYLOAD}
        )
        created = self.roundtrip("/api/cbt/records/", "emotions", "emotions_now")
        self.assertEqual(created["emotions"], [])

    def test_mood_graph_with_remapped_references(self):
        cat = self.post("/api/activity-categories/", {"encrypted_payload": PAYLOAD})
        act = self.post(
            "/api/activities/", {"category": cat["id"], "encrypted_payload": PAYLOAD}
        )
        mood = self.post("/api/moods/", {"encrypted_payload": PAYLOAD})
        self.post("/api/properties/", {"encrypted_payload": PAYLOAD})
        self.post("/api/habits/", {"encrypted_payload": PAYLOAD})
        self.post(
            "/api/statuses/",
            {
                "timestamp": "2026-11-01T10:00:00Z",
                "activity_ids": [act["id"]],
                "encrypted_payload": PAYLOAD,
            },
        )

        new_cat = self.roundtrip("/api/activity-categories/")
        new_act = self.roundtrip(
            "/api/activities/?include_hidden=true", category=new_cat["id"]
        )
        self.assertEqual(new_act["category"], new_cat["id"])
        self.roundtrip("/api/moods/")
        self.roundtrip("/api/properties/")
        self.post("/api/letters/", {"encrypted_payload": PAYLOAD})
        self.roundtrip("/api/letters/")
        self.roundtrip("/api/habits/")
        new_status = self.roundtrip(
            "/api/statuses/",
            "attachments",
            "activities",
            mood=None,
            activity_ids=[new_act["id"]],
        )
        self.assertEqual(
            parse_datetime(new_status["timestamp"]),
            parse_datetime("2026-11-01T10:00:00Z"),
        )
        self.assertEqual([a["id"] for a in new_status["activities"]], [new_act["id"]])
        self.assertNotEqual(mood["id"], new_status["mood"])

    def test_health_log_with_nested_records(self):
        param = self.post("/api/health/parameters/", {"encrypted_payload": PAYLOAD})
        self.post(
            "/api/health/logs/",
            {
                "recorded_at": "2026-11-01T08:00:00Z",
                "encrypted_payload": PAYLOAD,
                "records": [{"parameter": param["id"], "encrypted_payload": PAYLOAD}],
            },
        )
        new_param = self.roundtrip("/api/health/parameters/")
        self.roundtrip(
            "/api/health/logs/",
            records=[
                {
                    "parameter": new_param["id"],
                    "value": None,
                    "encrypted_payload": PAYLOAD,
                }
            ],
        )
        logs = self.list("/api/health/logs/")
        self.assertEqual(len(logs), 2)
        params = sorted(r["parameter"]["id"] for log in logs for r in log["records"])
        self.assertEqual(params, sorted([param["id"], new_param["id"]]))

    def test_dream_with_themes(self):
        theme = self.post("/api/dream-themes/", {"name": "Flying"})
        self.post(
            "/api/dreams/",
            {"type": 0, "theme_ids": [theme["id"]], "encrypted_payload": PAYLOAD},
        )
        created = self.roundtrip(
            "/api/dreams/", "attachments", "themes", mood=None, theme_ids=[theme["id"]]
        )
        self.assertEqual([t["id"] for t in created["themes"]], [theme["id"]])

    def test_health_and_people_records(self):
        for url in (
            "/api/health/medications/",
            "/api/health/vaccinations/",
            "/api/friends/",
        ):
            with self.subTest(url=url):
                self.post(url, {"encrypted_payload": PAYLOAD})
                self.roundtrip(url)

    def test_planner_events_and_tasks(self):
        cal = self.post("/api/planner/calendars/", {"encrypted_payload": PAYLOAD})
        self.post(
            "/api/planner/events/",
            {
                "calendar": cal["id"],
                "start": "2026-11-05T09:00:00Z",
                "encrypted_payload": PAYLOAD,
            },
        )
        lst = self.post("/api/planner/task-lists/", {"encrypted_payload": PAYLOAD})
        self.post(
            "/api/planner/tasks/",
            {"task_list": lst["id"], "encrypted_payload": PAYLOAD},
        )

        new_cal = self.post(
            "/api/planner/calendars/",
            import_body(
                next(
                    c
                    for c in self.list("/api/planner/calendars/")
                    if not c.get("virtual_key")
                ),
                "virtual_key",
            ),
        )
        event = self.roundtrip("/api/planner/events/", calendar=new_cal["id"])
        self.assertEqual(event["calendar"], new_cal["id"])
        new_list = self.post(
            "/api/planner/task-lists/",
            import_body(
                next(
                    t
                    for t in self.list("/api/planner/task-lists/")
                    if not t.get("virtual_key")
                ),
                "virtual_key",
            ),
        )
        task = self.roundtrip("/api/planner/tasks/", task_list=new_list["id"])
        self.assertEqual(task["task_list"], new_list["id"])
