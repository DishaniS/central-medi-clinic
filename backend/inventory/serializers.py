from copy import copy
import re

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from rest_framework import serializers

from .errors import model_validation_error
from .expiry import calculate_expiry, reference_date
from .models import Category, PharmaceuticalItem
from .validation import validate_and_save
from .concurrency import record_version


def save_validated_item(item, **save_kwargs):
    """Validate/save atomically and sanitize integrity races after rollback."""
    try:
        with transaction.atomic():
            validate_and_save(item, **save_kwargs)
    except DjangoValidationError as error:
        raise model_validation_error(error) from error
    except IntegrityError as error:
        raise serializers.ValidationError({
            "non_field_errors": ["The item conflicts with the current data. Refresh and try again."]
        }) from error
    return item


class ISODateField(serializers.DateField):
    def to_internal_value(self, data):
        if not isinstance(data, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", data):
            self.fail("invalid", format="YYYY-MM-DD")
        return super().to_internal_value(data)


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name", "display_order"]
        read_only_fields = fields


class PharmaceuticalItemSerializer(serializers.ModelSerializer):
    record_version = serializers.SerializerMethodField()

    def get_record_version(self, instance):
        return record_version(instance)

    remaining_days = serializers.IntegerField(read_only=True)
    warning_start_date = serializers.DateField(read_only=True, format="iso-8601")
    expiry_status = serializers.CharField(read_only=True)
    # Include inactive categories in lookup: the model distinguishes retaining an
    # existing reference from a new assignment. The dropdown API stays active-only.
    category = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.all(),
        pk_field=serializers.IntegerField(min_value=1, max_value=9223372036854775807),
    )
    category_name = serializers.CharField(source="category.name", read_only=True)
    manufacturing_date = ISODateField(format="iso-8601", input_formats=["iso-8601"])
    expiry_date = ISODateField(format="iso-8601", input_formats=["iso-8601"])

    class Meta:
        model = PharmaceuticalItem
        fields = [
            "id", "category", "category_name", "brand_name", "generic_name",
            "manufacturing_date", "expiry_date", "remaining_expiry_units",
            "created_at", "updated_at", "is_archived",
            "remaining_days", "warning_start_date", "expiry_status", "record_version",
        ]
        read_only_fields = [
            "id", "category_name", "created_at", "updated_at", "is_archived",
            "remaining_days", "warning_start_date", "expiry_status", "record_version",
        ]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.reference_date = self.context.get("reference_date")
        if self.reference_date is None:
            self.reference_date = reference_date()

    def to_representation(self, instance):
        result = super().to_representation(instance)
        info = calculate_expiry(instance.expiry_date, self.reference_date)
        result.update(
            remaining_days=info.remaining_days,
            warning_start_date=info.warning_start_date.isoformat(),
            expiry_status=info.expiry_status.value,
        )
        return result

    def to_internal_value(self, data):
        if isinstance(data, dict):
            errors = {}
            for field in data:
                if field in self.Meta.read_only_fields:
                    errors[field] = ["This field is managed by the server and cannot be supplied."]
                elif field not in self.fields:
                    errors[field] = ["This field is not supported."]
            if errors:
                raise serializers.ValidationError(errors)
        return super().to_internal_value(data)

    def validate(self, attrs):
        if self.partial and not attrs:
            raise serializers.ValidationError({"non_field_errors": ["Supply at least one writable field."]})
        # Work on a separate instance so failed validation never mutates the
        # original object. Persisted identity is retained for inactive-category rules.
        candidate = copy(self.instance) if self.instance is not None else PharmaceuticalItem()
        for field, value in attrs.items():
            setattr(candidate, field, value)
        try:
            candidate.full_clean()
        except DjangoValidationError as error:
            raise model_validation_error(error) from error
        return {field: getattr(candidate, field) for field in attrs}

    def create(self, validated_data):
        return save_validated_item(PharmaceuticalItem(**validated_data))

    def update(self, instance, validated_data):
        for field, value in validated_data.items():
            setattr(instance, field, value)
        return save_validated_item(instance)
