import os.path

from colorfield.fields import ColorField
from django.contrib.auth import get_user_model
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

from moodyduck.common.helpers import get_upload_path


class Mood(models.Model):
    class Meta:
        ordering = ["-value"]

    user = models.ForeignKey(get_user_model(), models.CASCADE)
    name = models.CharField(max_length=64, null=True, blank=True)
    icon = models.CharField(default="ph ph-star", max_length=64, null=True, blank=True)
    color = ColorField(null=True, blank=True)
    value = models.IntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(255)],
        null=True,
        blank=True,
    )
    encrypted_payload = models.JSONField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.name or ""


class Status(models.Model):
    class Meta:
        ordering = ["timestamp"]

    user = models.ForeignKey(get_user_model(), models.CASCADE)
    timestamp = models.DateTimeField(default=timezone.now)
    mood = models.ForeignKey(Mood, models.SET_NULL, null=True)
    title = models.CharField(max_length=64, null=True, blank=True)
    text = models.TextField(null=True, blank=True)
    source = models.CharField(max_length=128, null=True, blank=True, db_index=True)
    encrypted_payload = models.JSONField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def short_text(self):
        if self.encrypted_payload:
            return self.title or ""
        return self.title or (self.text[:64] if self.text else "")

    @property
    def is_encrypted(self):
        return bool(self.encrypted_payload)

    @property
    def activity_set(self):
        return [sa.activity for sa in self.statusactivity_set.all()]

    def __str__(self):
        return self.short_text


class ActivityCategory(models.Model):
    user = models.ForeignKey(get_user_model(), models.CASCADE)
    name = models.CharField(max_length=64, null=True, blank=True)
    icon = models.CharField(default="ph ph-check", max_length=64, null=True, blank=True)
    color = ColorField(null=True, blank=True)
    encrypted_payload = models.JSONField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.name or ""


class Activity(models.Model):
    class Meta:
        ordering = ["name"]

    user = models.ForeignKey(get_user_model(), models.CASCADE)
    name = models.CharField(max_length=64, null=True, blank=True)
    icon = models.CharField(default="ph ph-check", max_length=64, null=True, blank=True)
    color = ColorField(null=True, blank=True)
    category = models.ForeignKey(ActivityCategory, models.SET_NULL, null=True)
    hidden = models.BooleanField(default=False)
    encrypted_payload = models.JSONField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.name or ""


class StatusMedia(models.Model):
    status = models.ForeignKey(Status, models.CASCADE)
    file = models.FileField(get_upload_path)
    encrypted_payload = models.JSONField(null=True, blank=True)
    source = models.CharField(max_length=255, null=True, blank=True)

    @property
    def basename(self):
        return os.path.basename(self.file.name)


class StatusActivity(models.Model):
    status = models.ForeignKey(Status, models.CASCADE)
    activity = models.ForeignKey(Activity, models.CASCADE)
    comment = models.TextField(null=True, blank=True)


class Aspect(models.Model):
    user = models.ForeignKey(get_user_model(), models.CASCADE)
    name = models.CharField(max_length=64)
    icon = models.CharField(null=True, blank=True, max_length=64)


class AspectRating(models.Model):
    aspect = models.ForeignKey(Aspect, models.CASCADE)
    name = models.CharField(max_length=64)
    icon = models.CharField(default="ph ph-star", max_length=64)
    color = ColorField(default="#000000")
    value = models.IntegerField(
        validators=[MinValueValidator(0), MaxValueValidator(255)]
    )


class StatusAspectRating(models.Model):
    status = models.ForeignKey(Status, models.CASCADE)
    aspect_rating = models.ForeignKey(AspectRating, models.SET_NULL, null=True)
    comment = models.TextField(null=True, blank=True)


class CustomProperty(models.Model):
    class Meta:
        ordering = ["id"]

    user = models.ForeignKey(get_user_model(), models.CASCADE)
    encrypted_payload = models.JSONField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Property #{self.id}"


class Letter(models.Model):
    """A note the user writes to their future self, opened in a later review.

    Everything, including which year it is for, lives in the encrypted
    payload: { for_year, text, written_at }.
    """

    class Meta:
        ordering = ["id"]

    user = models.ForeignKey(get_user_model(), models.CASCADE)
    encrypted_payload = models.JSONField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Letter #{self.id}"
