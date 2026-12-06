"""Inventory error envelopes, preserving Phase 3 auth/CSRF contracts."""

from django.core.exceptions import NON_FIELD_ERRORS
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from accounts.errors import api_exception_handler


def model_validation_error(error):
    fields = error.message_dict if hasattr(error, "message_dict") else {NON_FIELD_ERRORS: error.messages}
    return ValidationError({
        "non_field_errors" if field == NON_FIELD_ERRORS else field: messages
        for field, messages in fields.items()
    })


def inventory_exception_handler(exc, context):
    if isinstance(exc, ValidationError):
        fields = exc.detail if isinstance(exc.detail, dict) else {"non_field_errors": exc.detail}
        return Response({"detail": "Validation failed.", "code": "validation_error", "errors": fields}, status=400)
    return api_exception_handler(exc, context)
