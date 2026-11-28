from django.apps import AppConfig


class PlannerConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "moodyduck.planner"

    def ready(self):
        from django.db.models.signals import pre_delete  # noqa: PLC0415

        from moodyduck.common.models import DeletionLog  # noqa: PLC0415

        from .models import CalendarEvent, Task  # noqa: PLC0415

        def _log_event(sender, instance, **kwargs):
            DeletionLog.objects.create(
                user_id=instance.calendar.user_id,
                resource_type="calendar_events",
                resource_id=instance.pk,
            )

        def _log_task(sender, instance, **kwargs):
            DeletionLog.objects.create(
                user_id=instance.task_list.user_id,
                resource_type="tasks",
                resource_id=instance.pk,
            )

        pre_delete.connect(_log_event, sender=CalendarEvent, weak=False)
        pre_delete.connect(_log_task, sender=Task, weak=False)
