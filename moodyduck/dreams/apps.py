from django.apps import AppConfig


class DreamsConfig(AppConfig):
    name = "moodyduck.dreams"

    def ready(self):
        from django.db.models.signals import (  # noqa: PLC0415
            post_delete,
            post_save,
            pre_delete,
        )

        from moodyduck.common.models import DeletionLog  # noqa: PLC0415
        from moodyduck.common.sync import touch  # noqa: PLC0415
        from moodyduck.mood.models import Mood  # noqa: PLC0415

        from .models import Dream, DreamMedia, DreamTheme  # noqa: PLC0415

        def handler(sender, instance, **kwargs):
            if instance.user_id:
                DeletionLog.objects.create(
                    user_id=instance.user_id,
                    resource_type="dreams",
                    resource_id=instance.pk,
                )

        pre_delete.connect(handler, sender=Dream, weak=False)

        def _touch_dream(sender, instance, **kwargs):
            touch(Dream, pk=instance.dream_id)

        for child in (DreamMedia, DreamTheme):
            post_save.connect(_touch_dream, sender=child, weak=False)
            post_delete.connect(_touch_dream, sender=child, weak=False)

        def _touch_mood_refs(sender, instance, **kwargs):
            touch(Dream, mood=instance)

        pre_delete.connect(_touch_mood_refs, sender=Mood, weak=False)
