from django.db import migrations


CATEGORIES = (
    "Syrup", "Tablets", "IV", "Milk Powders", "Sachets", "Cream", "Lotions", "Shampoo",
)


def seed_categories(apps, schema_editor):
    Category = apps.get_model("inventory", "Category")
    categories = Category.objects.using(schema_editor.connection.alias)
    for display_order, name in enumerate(CATEGORIES, start=1):
        categories.update_or_create(
            name__iexact=name,
            defaults={"name": name, "display_order": display_order, "is_active": True},
        )


class Migration(migrations.Migration):
    dependencies = [("inventory", "0001_initial")]

    # Retain categories and any references when reversing this data migration.
    operations = [migrations.RunPython(seed_categories, migrations.RunPython.noop)]
