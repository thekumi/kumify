from uuid import uuid4

from django.contrib.auth import get_user_model
from django.db import models


class GPSTrack(models.Model):
    id = models.UUIDField(default=uuid4, primary_key=True)
    user = models.ForeignKey(get_user_model(), models.CASCADE)
    # {"name": ...}, encrypted with the user's data key
    encrypted_payload = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class GPSToken(models.Model):
    name = models.CharField(max_length=128, null=True, blank=True)
    track = models.ForeignKey(GPSTrack, models.CASCADE)
    token = models.UUIDField(default=uuid4)
    # {"name": ...}, encrypted with the user's data key. Replaces `name`.
    encrypted_payload = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    # Permissions. Only `write` is used: points are encrypted for the owner,
    # so a token holder could not read them anyway (see MD-9).
    read = models.BooleanField(default=False)
    write = models.BooleanField(default=False)
    history = models.BooleanField(default=False)


class GPSPoint(models.Model):
    track = models.ForeignKey(GPSTrack, models.CASCADE)

    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    altitude = models.FloatField(null=True, blank=True)

    timestamp = models.DateTimeField()
    token = models.ForeignKey(GPSToken, models.SET_NULL, null=True)

    # Optional additional information
    battery = models.FloatField(null=True, blank=True)
    accuracy = models.FloatField(null=True, blank=True)
    speed = models.FloatField(null=True, blank=True)
    bearing = models.FloatField(null=True, blank=True)
    satellites = models.IntegerField(null=True, blank=True)
    user_agent = models.TextField(null=True, blank=True)
    encrypted_payload = models.JSONField(null=True, blank=True)
