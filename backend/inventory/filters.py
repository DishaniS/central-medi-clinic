import re

from django.db.models import Q
from rest_framework.exceptions import ValidationError
from rest_framework.filters import BaseFilterBackend

from .expiry import ExpiryStatus, status_query


ORDERING_FIELDS = {
    "expiry_date", "brand_name", "generic_name", "manufacturing_date", "created_at", "updated_at",
}


class InventoryFilter(BaseFilterBackend):
    def filter_queryset(self, request, queryset, view):
        requested = request.query_params.get("expiry_status")
        if requested is not None:
            requested = requested.strip()
            if requested not in ExpiryStatus:
                raise ValidationError({"expiry_status": ["Use normal, expiring_soon, or expired."]})
        fixed = getattr(view, "fixed_expiry_status", None)
        if fixed is not None and requested is not None and requested != fixed:
            raise ValidationError({"expiry_status": [f"This endpoint requires expiry_status={fixed}."]})
        selected_status = fixed or requested
        if selected_status is not None:
            queryset = queryset.filter(status_query(selected_status, view.reference_date))

        search = request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(Q(brand_name__icontains=search) | Q(generic_name__icontains=search))

        if "category" in request.query_params:
            category = request.query_params["category"].strip()
            if not re.fullmatch(r"[0-9]+", category) or not category.strip("0"):
                raise ValidationError({"category": ["Enter a positive category ID."]})
            # BigAutoField IDs cannot exceed the signed 64-bit database range.
            number = category.lstrip("0")
            if len(number) > 19 or (len(number) == 19 and number > "9223372036854775807"):
                queryset = queryset.none()
            else:
                queryset = queryset.filter(category_id=int(number))

        if "ordering" in request.query_params:
            ordering = [field.strip() for field in request.query_params["ordering"].split(",")]
            if any(not field or field.removeprefix("-") not in ORDERING_FIELDS for field in ordering):
                raise ValidationError({"ordering": [
                    "Use comma-separated fields (optionally prefixed with -): " + ", ".join(sorted(ORDERING_FIELDS)) + "."
                ]})
            ordering = list(dict.fromkeys(ordering))
            queryset = queryset.order_by(*ordering, "id")
        else:
            queryset = queryset.order_by("expiry_date", "brand_name", "id")
        return queryset
