"""Shared helpers for the SPA's offline sync protocol.

Every synced model carries an ``updated_at`` (auto_now) column. Clients pull
incrementally with ``?since=<cursor>`` where the cursor is the server time
reported in the ``X-Sync-Time`` header of their previous response, and
periodically reconcile against ``/api/sync/manifest/`` to repair anything the
incremental path missed.
"""

from datetime import UTC, datetime

from django.core.exceptions import ValidationError
from django.utils import timezone
from rest_framework import serializers

SYNC_TIME_HEADER = "X-Sync-Time"

_datetime_field = serializers.DateTimeField()


def format_dt(value):
    """Render a datetime exactly as DRF serializers do, so clients can compare strings."""
    return _datetime_field.to_representation(value) if value else None


def parse_dt(value):
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return None
    if timezone.is_naive(dt):
        dt = timezone.make_aware(dt, UTC)
    return dt


def touch(model, **filters):
    """Bump ``updated_at`` on matching rows so incremental sync picks them up."""
    model.objects.filter(**filters).update(updated_at=timezone.now())


class SyncFieldsMixin:
    """Expose ``updated_at`` read-only on serializers of synced models."""

    def get_field_names(self, declared_fields, info):
        names = list(super().get_field_names(declared_fields, info))
        if "updated_at" not in names and "updated_at" in info.fields:
            names.append("updated_at")
        return names

    def get_extra_kwargs(self):
        extra = super().get_extra_kwargs()
        extra.setdefault("updated_at", {})["read_only"] = True
        return extra


class SinceFilterMixin:
    """Sync support for list actions on a viewset of a synced model.

    ``?since=<iso>`` returns rows with ``updated_at`` after that instant.
    ``?ids=1,2,3`` returns only those rows (used by manifest reconciliation).
    Every list response carries ``X-Sync-Time``: the server time captured
    before the query ran, which the client stores as its next cursor.
    """

    def list(self, request, *args, **kwargs):
        started = timezone.now()
        response = super().list(request, *args, **kwargs)
        response[SYNC_TIME_HEADER] = format_dt(started)
        return response

    def filter_queryset(self, queryset):
        qs = super().filter_queryset(queryset)
        if self.action != "list":
            return qs
        params = self.request.query_params
        since = params.get("since")
        if since:
            since_dt = parse_dt(since)
            if since_dt is not None:
                qs = qs.filter(updated_at__gt=since_dt)
        ids = params.get("ids")
        if ids is not None:
            try:
                qs = qs.filter(pk__in=[i for i in ids.split(",") if i])
            except (ValueError, ValidationError):
                qs = qs.none()
        return qs
