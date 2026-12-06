"""Calendar-date expiry rules; no persisted status or database date arithmetic."""

from calendar import monthrange
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import date
from enum import StrEnum

from django.db.models import Q
from django.utils import timezone


WARNING_MONTHS = 3
_reference_date = ContextVar("inventory_reference_date", default=None)


class ExpiryStatus(StrEnum):
    NORMAL = "normal"
    EXPIRING_SOON = "expiring_soon"
    EXPIRED = "expired"


def reference_date():
    """Reuse the request snapshot; admin/scripts retain the local-date fallback."""
    value = _reference_date.get()
    return value if value is not None else timezone.localdate()


@contextmanager
def using_reference_date(value):
    token = _reference_date.set(value)
    try:
        yield
    finally:
        _reference_date.reset(token)


def warning_start_date(expiry_date):
    month_index = (expiry_date.year - 1) * 12 + expiry_date.month - 1 - WARNING_MONTHS
    if month_index < 0:
        # The mathematical warning predates Python's representable calendar.
        return date.min
    year_index, month_index = divmod(month_index, 12)
    year, month = year_index + 1, month_index + 1
    return date(year, month, min(expiry_date.day, monthrange(year, month)[1]))


def warning_upper_bound(value):
    """Inclusive inverse of warning subtraction, including end-of-month clamps."""
    month_index = (value.year - 1) * 12 + value.month - 1 + WARNING_MONTHS
    if month_index >= date.max.year * 12:
        return date.max
    year_index, month_index = divmod(month_index, 12)
    year, month = year_index + 1, month_index + 1
    last_day = monthrange(year, month)[1]
    day = last_day if value.day == monthrange(value.year, value.month)[1] else min(value.day, last_day)
    return date(year, month, day)


@dataclass(frozen=True)
class ExpiryInfo:
    remaining_days: int
    warning_start_date: date
    expiry_status: ExpiryStatus


def calculate_expiry(expiry_date, as_of=None):
    today = as_of if as_of is not None else reference_date()
    warning = warning_start_date(expiry_date)
    if expiry_date < today:
        status = ExpiryStatus.EXPIRED
    elif today >= warning:
        status = ExpiryStatus.EXPIRING_SOON
    else:
        status = ExpiryStatus.NORMAL
    return ExpiryInfo((expiry_date - today).days, warning, status)


def status_query(status, as_of):
    """Portable indexed date-range predicates, shared by filters and summaries."""
    status = ExpiryStatus(status)
    if status == ExpiryStatus.EXPIRED:
        return Q(expiry_date__lt=as_of)
    upper = warning_upper_bound(as_of)
    if status == ExpiryStatus.EXPIRING_SOON:
        return Q(expiry_date__gte=as_of, expiry_date__lte=upper)
    return Q(expiry_date__gt=upper)
