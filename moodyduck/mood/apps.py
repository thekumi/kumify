from django.apps import AppConfig


class MoodConfig(AppConfig):
    name = "moodyduck.mood"

    def ready(self):
        from django.db.models.signals import (  # noqa: PLC0415
            post_delete,
            post_save,
            pre_delete,
        )

        from moodyduck.common.models import DeletionLog  # noqa: PLC0415
        from moodyduck.common.sync import touch  # noqa: PLC0415

        from .models import (  # noqa: PLC0415
            Activity,
            ActivityCategory,
            CustomProperty,
            Letter,
            Mood,
            Status,
            StatusActivity,
            StatusMedia,
        )

        def _log(resource_type):
            def handler(sender, instance, **kwargs):
                if instance.user_id:
                    DeletionLog.objects.create(
                        user_id=instance.user_id,
                        resource_type=resource_type,
                        resource_id=instance.pk,
                    )

            return handler

        pre_delete.connect(_log("moods"), sender=Mood, weak=False)
        pre_delete.connect(
            _log("activity_categories"), sender=ActivityCategory, weak=False
        )
        pre_delete.connect(_log("activities"), sender=Activity, weak=False)
        pre_delete.connect(_log("statuses"), sender=Status, weak=False)
        pre_delete.connect(_log("properties"), sender=CustomProperty, weak=False)
        pre_delete.connect(_log("letters"), sender=Letter, weak=False)

        # Statuses embed their attachments and activities, so a change to
        # either must bump the status or other devices never see it.
        def _touch_status(sender, instance, **kwargs):
            touch(Status, pk=instance.status_id)

        for child in (StatusMedia, StatusActivity):
            post_save.connect(_touch_status, sender=child, weak=False)
            post_delete.connect(_touch_status, sender=child, weak=False)

        # SET_NULL cascades run as a bulk UPDATE that skips auto_now.
        def _touch_mood_refs(sender, instance, **kwargs):
            touch(Status, mood=instance)

        def _touch_category_refs(sender, instance, **kwargs):
            touch(Activity, category=instance)

        pre_delete.connect(_touch_mood_refs, sender=Mood, weak=False)
        pre_delete.connect(_touch_category_refs, sender=ActivityCategory, weak=False)
