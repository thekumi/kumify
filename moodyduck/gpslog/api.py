"""REST API for GPS tracks, their logger tokens and points (MD-9).

Track and token names are encrypted with the user's data key. Points are
encrypted on arrival with the user's public key (see views.GPSLogView), so the
API hands out ciphertext and the client decrypts it.
"""

from datetime import datetime

from django.conf import settings
from django.db.models import Count, Max, Min
from django.shortcuts import get_object_or_404
from rest_framework import mixins, permissions, serializers, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from moodyduck.common.sync import format_dt

from .models import GPSPoint, GPSToken, GPSTrack

# Upper bound for one points request; the client asks for a day at a time.
MAX_POINTS = 10000


class GPSTrackSerializer(serializers.ModelSerializer):
    point_count = serializers.IntegerField(read_only=True)
    first_point_at = serializers.DateTimeField(read_only=True)
    last_point_at = serializers.DateTimeField(read_only=True)

    class Meta:
        model = GPSTrack
        fields = [
            "id",
            "encrypted_payload",
            "created_at",
            "updated_at",
            "point_count",
            "first_point_at",
            "last_point_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]


class GPSTrackViewSet(viewsets.ModelViewSet):
    serializer_class = GPSTrackSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        return (
            GPSTrack.objects.filter(user=self.request.user)
            .annotate(
                point_count=Count("gpspoint"),
                first_point_at=Min("gpspoint__timestamp"),
                last_point_at=Max("gpspoint__timestamp"),
            )
            .order_by("created_at")
        )

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def create(self, request, *args, **kwargs):
        response = super().create(request, *args, **kwargs)
        # Return the annotated fields too
        track = self.get_queryset().get(pk=response.data["id"])
        response.data = self.get_serializer(track).data
        return response


class GPSTokenSerializer(serializers.ModelSerializer):
    point_count = serializers.IntegerField(read_only=True)
    last_point_at = serializers.DateTimeField(read_only=True)

    class Meta:
        model = GPSToken
        fields = [
            "id",
            "token",
            "encrypted_payload",
            "created_at",
            "point_count",
            "last_point_at",
        ]
        read_only_fields = ["id", "token", "created_at"]


class GPSTokenViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Logger tokens of one track. New tokens may only write points."""

    serializer_class = GPSTokenSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None

    def get_track(self):
        return get_object_or_404(
            GPSTrack, pk=self.kwargs["track_pk"], user=self.request.user
        )

    def get_queryset(self):
        return (
            GPSToken.objects.filter(track=self.get_track())
            .annotate(
                point_count=Count("gpspoint"),
                last_point_at=Max("gpspoint__timestamp"),
            )
            .order_by("created_at")
        )

    def perform_create(self, serializer):
        serializer.save(track=self.get_track(), write=True)

    def create(self, request, *args, **kwargs):
        response = super().create(request, *args, **kwargs)
        token = self.get_queryset().get(pk=response.data["id"])
        response.data = self.get_serializer(token).data
        return response


def _parse_dt(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return False
    return parsed if parsed.tzinfo else False


class GPSTrackPointsView(APIView):
    """A track's points between `from` and `to` (ISO 8601 with offset).

    Points stay encrypted. Plaintext columns (battery, accuracy, satellites,
    and coordinates of points from before encryption) are passed along.
    """

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, track_pk):
        track = get_object_or_404(GPSTrack, pk=track_pk, user=request.user)
        start = _parse_dt(request.query_params.get("from"))
        end = _parse_dt(request.query_params.get("to"))
        if start is False or end is False:
            return Response(
                {"detail": "from and to must be ISO 8601 datetimes with an offset."},
                status=400,
            )

        qs = GPSPoint.objects.filter(track=track)
        if start:
            qs = qs.filter(timestamp__gte=start)
        if end:
            qs = qs.filter(timestamp__lt=end)
        rows = list(qs.order_by("timestamp")[: MAX_POINTS + 1])
        truncated = len(rows) > MAX_POINTS
        return Response(
            {
                "points": [
                    {
                        "id": p.pk,
                        "t": format_dt(p.timestamp),
                        "track": str(p.track_id),
                        "token": p.token_id,
                        "encrypted_payload": p.encrypted_payload,
                        "latitude": p.latitude,
                        "longitude": p.longitude,
                        "battery": p.battery,
                        "accuracy": p.accuracy,
                        "satellites": p.satellites,
                    }
                    for p in rows[:MAX_POINTS]
                ],
                "truncated": truncated,
            }
        )


class GPSConfigView(APIView):
    """Map settings. Without a tile server the client draws the route only."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(
            {
                "tile_url": settings.GPS_TILE_URL or None,
                "tile_attribution": settings.GPS_TILE_ATTRIBUTION,
                "tile_max_zoom": settings.GPS_TILE_MAX_ZOOM,
            }
        )
