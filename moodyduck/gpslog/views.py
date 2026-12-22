import math
from datetime import UTC, datetime

from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import csrf_exempt

from moodyduck.keystore.crypto import encrypt_for_user
from moodyduck.keystore.models import UserKeyPair

from .models import GPSPoint, GPSToken, GPSTrack


def parse_tst(value):
    """The point time from a logger's `tst` (Unix seconds), or None if unusable.

    Missing, malformed and out-of-range values all give None, so the caller
    can fall back to the time the point arrived.
    """
    try:
        return datetime.fromtimestamp(float(value), tz=UTC)
    except (TypeError, ValueError, OSError, OverflowError):
        return None


def _number(value, cast=float):
    """`value` as a finite number, or None if missing or malformed."""
    try:
        number = cast(float(value))
    except (TypeError, ValueError, OverflowError):
        return None
    return number if math.isfinite(number) else None


# Loggers cannot send a CSRF token; the track and token UUIDs in the URL are
# the credential (MD-17).
@method_decorator(csrf_exempt, name="dispatch")
class GPSLogView(View):
    def dispatch(self, request, *args, **kwargs):
        self.gps_track = get_object_or_404(GPSTrack, id=self.kwargs["track"])
        self.gps_token = get_object_or_404(
            GPSToken, track=self.gps_track, token=self.kwargs["token"]
        )
        return super().dispatch(request, *args, **kwargs)

    def _ingest(self, params):
        if not self.gps_token.write:
            return HttpResponse(status=403)

        lat, lon = _number(params.get("lat")), _number(params.get("lon"))
        if lat is None or lon is None or abs(lat) > 90 or abs(lon) > 180:
            return HttpResponse(status=400)

        user = self.gps_track.user
        try:
            key_pair = UserKeyPair.objects.get(user=user)
        except UserKeyPair.DoesNotExist:
            return HttpResponse(
                "Encryption key not configured. Log in on a device first.",
                status=412,
            )

        fields = {"latitude": lat, "longitude": lon}
        for param, field in (("alt", "altitude"), ("spd", "speed"), ("dir", "bearing")):
            if (value := _number(params.get(param))) is not None:
                fields[field] = value

        timestamp = parse_tst(params.get("tst")) or timezone.now()

        GPSPoint.objects.create(
            track=self.gps_track,
            token=self.gps_token,
            timestamp=timestamp,
            battery=_number(params.get("batt")),
            accuracy=_number(params.get("acc")),
            satellites=_number(params.get("sat"), int),
            user_agent=self.request.META.get("HTTP_USER_AGENT") or None,
            encrypted_payload=encrypt_for_user(key_pair.public_key, fields),
        )
        return HttpResponse(status=201)

    def get(self, request, *args, **kwargs):
        return self._ingest(request.GET)

    def post(self, request, *args, **kwargs):
        return self._ingest(request.POST)
