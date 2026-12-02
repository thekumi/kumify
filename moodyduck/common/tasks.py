from datetime import timedelta

from celery import shared_task
from django.utils import timezone

from moodyduck.common.models import DeletionLog, IdempotencyKey


@shared_task
def prune_deletion_log():
    cutoff = timezone.now() - timedelta(days=30)
    deleted, _ = DeletionLog.objects.filter(deleted_at__lt=cutoff).delete()
    return deleted


@shared_task
def prune_idempotency_keys():
    # Keys only need to outlive the client's offline queue.
    cutoff = timezone.now() - timedelta(days=90)
    deleted, _ = IdempotencyKey.objects.filter(created_at__lt=cutoff).delete()
    return deleted
