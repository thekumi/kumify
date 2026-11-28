from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("planner", "0002_remove_task_priority"),
    ]

    operations = [
        migrations.AddField(
            model_name="calendarevent",
            name="updated_at",
            field=models.DateTimeField(auto_now=True),
        ),
        migrations.AddField(
            model_name="task",
            name="updated_at",
            field=models.DateTimeField(auto_now=True),
        ),
    ]
