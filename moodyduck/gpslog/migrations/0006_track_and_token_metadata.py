import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("gpslog", "0005_repair_sqlite_latitude_null"),
    ]

    operations = [
        migrations.AddField(
            model_name="gpstrack",
            name="encrypted_payload",
            field=models.JSONField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="gpstrack",
            name="created_at",
            field=models.DateTimeField(
                auto_now_add=True, default=django.utils.timezone.now
            ),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="gpstrack",
            name="updated_at",
            field=models.DateTimeField(auto_now=True),
        ),
        migrations.AddField(
            model_name="gpstoken",
            name="encrypted_payload",
            field=models.JSONField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="gpstoken",
            name="created_at",
            field=models.DateTimeField(
                auto_now_add=True, default=django.utils.timezone.now
            ),
            preserve_default=False,
        ),
    ]
