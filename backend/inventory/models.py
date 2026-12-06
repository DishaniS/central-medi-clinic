"""Inventory data and validation. Use full_clean() before application writes."""

from datetime import date, timedelta

from django.core.exceptions import ValidationError
from django.db import models, router
from django.db.models.functions import Lower
from django.utils import timezone

from .expiry import reference_date
from .concurrency import StaleRecord


def trim_text(instance, fields):
    """Normalize text before field length/required and uniqueness validation."""
    for field in fields:
        value = getattr(instance, field)
        if isinstance(value, str):
            setattr(instance, field, value.strip())


class Category(models.Model):
    name = models.CharField(
        max_length=100,
        unique=True,
        error_messages={"blank": "Enter a category name."},
    )
    display_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["display_order", "name"]
        verbose_name_plural = "categories"
        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                name="inventory_category_name_ci_uniq",
                violation_error_message="A category with this name already exists (ignoring case).",
            )
        ]

    def clean_fields(self, exclude=None):
        trim_text(self, ["name"])
        super().clean_fields(exclude=exclude)

    def __str__(self):
        return self.name


class PharmaceuticalItem(models.Model):
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name="pharmaceutical_items",
        error_messages={"null": "Select a category."},
    )
    brand_name = models.CharField(
        max_length=255, error_messages={"blank": "Enter a brand name."}
    )
    generic_name = models.CharField(
        max_length=255, error_messages={"blank": "Enter a generic name."}
    )
    manufacturing_date = models.DateField()
    expiry_date = models.DateField()
    remaining_expiry_units = models.CharField(
        max_length=255,
        error_messages={"blank": "Enter the remaining expiry units."},
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    is_archived = models.BooleanField(default=False)

    class Meta:
        ordering = ["expiry_date", "brand_name", "id"]
        verbose_name = "pharmaceutical item"
        indexes = [
            models.Index(
                fields=["expiry_date", "brand_name", "id"],
                name="inventory_item_expiry_idx",
            ),
            models.Index(
                fields=["is_archived", "expiry_date"],
                name="inventory_item_archive_idx",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(expiry_date__gt=models.F("manufacturing_date")),
                name="inventory_item_expiry_after_mfg",
                violation_error_message="Expiry date must be later than manufacturing date.",
            )
        ]

    @classmethod
    def from_db(cls, db, field_names, values):
        instance = super().from_db(db, field_names, values)
        instance._reviewed_timestamp = instance.__dict__.get('updated_at')
        return instance

    def refresh_from_db(self, *args, **kwargs):
        super().refresh_from_db(*args, **kwargs)
        if 'updated_at' in self.__dict__:
            self._reviewed_timestamp = self.updated_at

    def save(self, *args, **kwargs):
        if self._state.adding:
            kwargs["force_insert"] = True
            result = super().save(*args, **kwargs)
            self._reviewed_timestamp = self.updated_at
            return result
        if args or kwargs.get('force_insert'):
            raise ValueError('Use keyword update arguments for existing pharmaceutical records.')
        fields = kwargs.get('update_fields')
        if fields is not None and not fields:
            return
        expected = getattr(self, '_reviewed_timestamp', None)
        if expected is None:
            # Deferred instances must load the original version before writing.
            expected = self.updated_at
        database = kwargs.get('using') or self._state.db or router.db_for_write(type(self), instance=self)
        stamp = max(timezone.now(), expected + timedelta(microseconds=1))
        updates = {}
        for field in self._meta.concrete_fields:
            if field.primary_key or field.name in ('created_at', 'updated_at'):
                continue
            if fields is None or field.name in fields or field.attname in fields:
                updates[field.attname] = getattr(self, field.attname)
        updates['updated_at'] = stamp
        # One conditional SQL UPDATE is the actual conflict boundary on SQLite
        # and PostgreSQL. A stale instance can never overwrite a newer version.
        changed = type(self)._base_manager.using(database).filter(pk=self.pk, updated_at=expected).update(**updates)
        if changed != 1:
            raise StaleRecord()
        self.updated_at = stamp
        self._reviewed_timestamp = stamp

    def clean_fields(self, exclude=None):
        trim_text(self, ["brand_name", "generic_name", "remaining_expiry_units"])
        # DateField handles date objects and ISO strings. Reject other types with
        # a field error rather than letting date parsing raise a TypeError.
        errors = {}
        excluded = set(exclude or ())
        for field in ("manufacturing_date", "expiry_date"):
            value = getattr(self, field)
            if field not in excluded and value is not None and not isinstance(value, (date, str)):
                errors[field] = "Enter a valid date."
        try:
            super().clean_fields(exclude=excluded | errors.keys())
        except ValidationError as error:
            errors.update(error.message_dict)
        if errors:
            raise ValidationError(errors)

    def clean(self):
        super().clean()
        errors = {}
        manufactured = self.manufacturing_date
        expires = self.expiry_date
        if isinstance(manufactured, date):
            if manufactured > reference_date():
                errors["manufacturing_date"] = "Manufacturing date cannot be in the future."
            if isinstance(expires, date) and expires <= manufactured:
                errors["expiry_date"] = "Expiry date must be later than manufacturing date."

        if isinstance(self.category_id, int):
            database = self._state.db or router.db_for_read(type(self), instance=self)
            # Read persisted state, including when editing a deferred instance.
            original_category_id = None
            if not self._state.adding:
                original_category_id = (
                    type(self).objects.using(database)
                    .filter(pk=self.pk)
                    .values_list("category_id", flat=True)
                    .first()
                )
            if self._state.adding or original_category_id != self.category_id:
                if Category.objects.using(database).filter(pk=self.category_id, is_active=False).exists():
                    errors["category"] = "Select an active category for a new assignment."
        if errors:
            raise ValidationError(errors)

    def __str__(self):
        return f"{self.brand_name} (expires {self.expiry_date})"
