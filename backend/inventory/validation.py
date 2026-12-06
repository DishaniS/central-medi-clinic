"""Explicit validation boundary for programmatic model writes.

Admin ModelForms already run model validation. Future serializers must merge
updates into the instance, call full_clean(), translate ValidationError to DRF
field errors, and only then save. This helper supports scripts and services.
"""


def validate_and_save(instance, **save_kwargs):
    """Validate the complete instance, then save using normal Django semantics.

    With update_fields, include normalized text fields that should be persisted;
    include updated_at if the timestamp should advance on a partial save.
    PharmaceuticalItem.save() enforces a conditional timestamp/version update.
    QuerySet.update()/bulk_update() are not supported application mutation paths.
    """
    instance.full_clean()
    instance.save(**save_kwargs)
    return instance
