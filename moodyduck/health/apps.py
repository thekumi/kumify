from django.apps import AppConfig


class HealthConfig(AppConfig):
    name = "moodyduck.health"

    def ready(self):
        from django.db.models.signals import (  # noqa: PLC0415
            post_delete,
            post_save,
            pre_delete,
        )

        from moodyduck.common.models import DeletionLog  # noqa: PLC0415
        from moodyduck.common.sync import touch  # noqa: PLC0415
        from moodyduck.planner.registry import (  # noqa: PLC0415
            register_virtual_calendar,
        )

        from .models import (  # noqa: PLC0415
            HealthLog,
            HealthParameter,
            HealthRecord,
            Medication,
            Vaccination,
        )

        register_virtual_calendar("health.medications", color="#059669")
        register_virtual_calendar("health.vaccinations", color="#DC2626")

        def _log(resource_type):
            def handler(sender, instance, **kwargs):
                user_id = getattr(instance, "user_id", None)
                if user_id:
                    DeletionLog.objects.create(
                        user_id=user_id,
                        resource_type=resource_type,
                        resource_id=instance.pk,
                    )

            return handler

        pre_delete.connect(_log("health_logs"), sender=HealthLog, weak=False)
        pre_delete.connect(
            _log("health_parameters"), sender=HealthParameter, weak=False
        )
        pre_delete.connect(_log("medications"), sender=Medication, weak=False)
        pre_delete.connect(_log("vaccinations"), sender=Vaccination, weak=False)

        def _touch_log(sender, instance, **kwargs):
            touch(HealthLog, pk=instance.log_id)

        post_save.connect(_touch_log, sender=HealthRecord, weak=False)
        post_delete.connect(_touch_log, sender=HealthRecord, weak=False)
