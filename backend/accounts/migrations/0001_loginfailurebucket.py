from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True
    dependencies = []
    operations = [migrations.CreateModel(
        name="LoginFailureBucket",
        fields=[
            ("key", models.CharField(max_length=80, primary_key=True, serialize=False)),
            ("failures", models.PositiveIntegerField(default=0)),
            ("expires_at", models.DateTimeField(db_index=True, null=True)),
        ],
    )]
