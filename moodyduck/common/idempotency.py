"""Idempotent creates for the SPA's offline queue.

A create can reach the server even though the client never saw the answer
(the request timed out, the connection dropped). The client then queues it and
sends it again later. To keep that from making a duplicate, the client sends
an ``Idempotency-Key`` header with a random key per logical create, and reuses
the same key on every retry. The first request records which object it
created; any later request with the same key gets that object back instead.
"""

from django.db import IntegrityError, transaction
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .models import IdempotencyKey

IDEMPOTENCY_HEADER = "Idempotency-Key"
REPLAYED_HEADER = "Idempotent-Replayed"
MAX_KEY_LENGTH = 64


class _Replay(Exception):
    """Carries a replayed response out of ``initial`` past the handler."""

    def __init__(self, response):
        super().__init__()
        self.response = response


class IdempotentCreateMixin:
    """Makes the ``create`` action of a ModelViewSet honour ``Idempotency-Key``.

    Requests without the header behave exactly as before. This hooks the
    request lifecycle (dispatch, initial, finalize_response) rather than
    ``create``/``perform_create``, because viewsets override those without
    calling super, which would silently bypass a mixin.
    """

    _idempotency_key = None
    _replayed = False

    def dispatch(self, request, *args, **kwargs):
        if request.method != "POST" or not request.headers.get(IDEMPOTENCY_HEADER):
            return super().dispatch(request, *args, **kwargs)
        # One transaction for the new object and its key row, so a request
        # that loses the race on the key's unique constraint leaves nothing.
        try:
            with transaction.atomic():
                return super().dispatch(request, *args, **kwargs)
        except IntegrityError:
            if self._idempotency_key is None:
                raise
            replay = self._replay(self._idempotency_key)
            if replay is None:
                raise
            return self.finalize_response(self.request, replay, *args, **kwargs)

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        key = request.headers.get(IDEMPOTENCY_HEADER)
        if self.action != "create" or not key:
            return
        if len(key) > MAX_KEY_LENGTH:
            raise ValidationError(
                {
                    "detail": f"{IDEMPOTENCY_HEADER} must be at most {MAX_KEY_LENGTH} characters."
                }
            )
        self._idempotency_key = key
        replay = self._replay(key)
        if replay is not None:
            raise _Replay(replay)

    def handle_exception(self, exc):
        if isinstance(exc, _Replay):
            return exc.response
        return super().handle_exception(exc)

    def finalize_response(self, request, response, *args, **kwargs):
        if (
            self._idempotency_key
            and not self._replayed
            and response.status_code == status.HTTP_201_CREATED
        ):
            IdempotencyKey.objects.create(
                user=request.user,
                key=self._idempotency_key,
                resource=self._resource_label(),
                object_id=str(response.data["id"]),
            )
        return super().finalize_response(request, response, *args, **kwargs)

    def _resource_label(self):
        return self.get_queryset().model._meta.label_lower

    def _replay(self, key):
        record = IdempotencyKey.objects.filter(user=self.request.user, key=key).first()
        if record is None:
            return None
        self._replayed = True
        if record.resource != self._resource_label():
            return Response(
                {
                    "detail": f"This {IDEMPOTENCY_HEADER} was already used for a different kind of record."
                },
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        instance = self.get_queryset().filter(pk=record.object_id).first()
        if instance is None:
            # Created, then deleted before this retry arrived. Recreating it
            # would undo the deletion.
            return Response(
                {"detail": "The record this request created has since been deleted."},
                status=status.HTTP_410_GONE,
            )
        return Response(
            self.get_serializer(instance).data,
            status=status.HTTP_201_CREATED,
            headers={REPLAYED_HEADER: "true"},
        )
