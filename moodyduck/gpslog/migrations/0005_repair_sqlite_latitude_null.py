from django.db import migrations, models


def _forward(apps, schema_editor):
    """Make latitude nullable on SQLite, where 0004 left it NOT NULL (MD-63).

    0004 rebuilt the SQLite table once per column from the historical model,
    and the second rebuild restored latitude's NOT NULL. The model state
    already says null=True, so one rebuild from it fixes the table. Other
    databases, and SQLite tables that are already correct, are left alone.
    """
    if schema_editor.connection.vendor != "sqlite":
        return
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("PRAGMA table_info(gpslog_gpspoint)")
        notnull = {row[1]: row[3] for row in cursor.fetchall()}
    if not notnull.get("latitude"):
        return
    GPSPoint = apps.get_model("gpslog", "GPSPoint")
    strict = models.FloatField()
    strict.set_attributes_from_name("latitude")
    strict.model = GPSPoint
    schema_editor.alter_field(GPSPoint, strict, GPSPoint._meta.get_field("latitude"))


class Migration(migrations.Migration):
    dependencies = [
        ("gpslog", "0004_alter_gpspoint_latitude_alter_gpspoint_longitude"),
    ]

    operations = [migrations.RunPython(_forward, migrations.RunPython.noop)]
