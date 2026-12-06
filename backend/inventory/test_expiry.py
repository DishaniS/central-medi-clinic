from calendar import monthrange
from datetime import date, datetime, timedelta, timezone as datetime_timezone
from unittest.mock import patch

from django.test import SimpleTestCase
from django.utils import timezone

from .expiry import (
    ExpiryStatus, calculate_expiry, reference_date, using_reference_date,
    warning_start_date, warning_upper_bound,
)


class ExpiryCalculationTests(SimpleTestCase):
    def test_confirmed_warning_examples(self):
        examples = [
            (date(2027, 1, 1), date(2026, 10, 1)),
            (date(2027, 5, 31), date(2027, 2, 28)),
            (date(2028, 5, 31), date(2028, 2, 29)),
            (date(2027, 8, 31), date(2027, 5, 31)),
            (date(2027, 1, 15), date(2026, 10, 15)),
        ]
        for expires, warning in examples:
            with self.subTest(expires=expires):
                self.assertEqual(warning_start_date(expires), warning)

    def test_month_lengths_leap_centuries_and_year_boundaries(self):
        examples = [
            (date(2027, 7, 31), date(2027, 4, 30)),
            (date(2027, 3, 31), date(2026, 12, 31)),
            (date(2000, 5, 31), date(2000, 2, 29)),
            (date(2100, 5, 31), date(2100, 2, 28)),
            (date(2027, 2, 28), date(2026, 11, 28)),
        ]
        for expires, warning in examples:
            with self.subTest(expires=expires):
                self.assertEqual(warning_start_date(expires), warning)

    def test_remaining_days_and_status_confirmed_examples(self):
        today = date(2026, 12, 1)
        examples = [
            (date(2026, 11, 25), -6, ExpiryStatus.EXPIRED),
            (date(2026, 12, 1), 0, ExpiryStatus.EXPIRING_SOON),
            (date(2026, 12, 15), 14, ExpiryStatus.EXPIRING_SOON),
            (date(2027, 1, 1), 31, ExpiryStatus.EXPIRING_SOON),
            (date(2027, 3, 1), 90, ExpiryStatus.EXPIRING_SOON),
            (date(2027, 3, 2), 91, ExpiryStatus.NORMAL),
        ]
        for expires, remaining, status in examples:
            with self.subTest(expires=expires):
                result = calculate_expiry(expires, today)
                self.assertEqual(result.remaining_days, remaining)
                self.assertEqual(result.expiry_status, status)

    def test_status_boundary_priority_and_inclusivity(self):
        expires = date(2027, 5, 31)
        for today, status in [
            (date(2027, 2, 27), ExpiryStatus.NORMAL),
            (date(2027, 2, 28), ExpiryStatus.EXPIRING_SOON),
            (date(2027, 3, 1), ExpiryStatus.EXPIRING_SOON),
            (date(2027, 5, 30), ExpiryStatus.EXPIRING_SOON),
            (date(2027, 5, 31), ExpiryStatus.EXPIRING_SOON),
            (date(2027, 6, 1), ExpiryStatus.EXPIRED),
            (date(2030, 1, 1), ExpiryStatus.EXPIRED),
        ]:
            with self.subTest(today=today):
                self.assertEqual(calculate_expiry(expires, today).expiry_status, status)

    def test_calendar_warning_is_not_a_fixed_ninety_day_period(self):
        expires = date(2027, 10, 31)
        warning = warning_start_date(expires)
        self.assertEqual(warning, date(2027, 7, 31))
        self.assertEqual((expires - warning).days, 92)
        self.assertEqual(calculate_expiry(expires, warning).expiry_status, ExpiryStatus.EXPIRING_SOON)

    def test_remaining_days_leap_day_month_lengths_and_year_transition(self):
        for today, expires, days in [
            (date(2028, 2, 28), date(2028, 3, 1), 2),
            (date(2027, 2, 28), date(2027, 3, 1), 1),
            (date(2027, 12, 31), date(2028, 1, 1), 1),
            (date(2027, 4, 1), date(2027, 5, 1), 30),
            (date(2027, 5, 1), date(2027, 4, 1), -30),
        ]:
            with self.subTest(today=today, expires=expires):
                self.assertEqual(calculate_expiry(expires, today).remaining_days, days)

    def test_supported_date_limits_saturate_without_overflow(self):
        self.assertEqual(warning_start_date(date.min), date.min)
        self.assertEqual(warning_start_date(date(1, 3, 31)), date.min)
        self.assertEqual(warning_start_date(date(1, 4, 1)), date.min)
        self.assertEqual(warning_start_date(date.max), date(9999, 9, 30))
        self.assertEqual(warning_upper_bound(date.max), date.max)
        self.assertEqual(warning_upper_bound(date.min), date(1, 4, 1))
        self.assertEqual(calculate_expiry(date.min, date.max).remaining_days, (date.min - date.max).days)
        self.assertEqual(calculate_expiry(date.min, date.min).expiry_status, ExpiryStatus.EXPIRING_SOON)
        self.assertEqual(calculate_expiry(date.max, date.max).expiry_status, ExpiryStatus.EXPIRING_SOON)

    def test_confirmed_inverse_boundary_examples(self):
        for today, upper in [
            (date(2027, 2, 28), date(2027, 5, 31)),
            (date(2027, 2, 27), date(2027, 5, 27)),
            (date(2028, 2, 29), date(2028, 5, 31)),
            (date(2027, 1, 30), date(2027, 4, 30)),
        ]:
            with self.subTest(today=today):
                self.assertEqual(warning_upper_bound(today), upper)

    def test_inverse_agrees_across_complete_gregorian_cycle_and_month_ends(self):
        # One 400-year cycle includes Gregorian leap/century exceptions.
        for year in range(2000, 2400):
            for month in range(1, 13):
                last = monthrange(year, month)[1]
                for day in sorted({1, 27, 28, last - 1, last}):
                    today = date(year, month, day)
                    upper = warning_upper_bound(today)
                    for expires in (today, upper - timedelta(days=1), upper, upper + timedelta(days=1)):
                        expected = calculate_expiry(expires, today).expiry_status
                        derived = ExpiryStatus.EXPIRING_SOON if today <= expires <= upper else ExpiryStatus.NORMAL
                        self.assertEqual(expected, derived, (today, expires))

    def test_local_colombo_date_can_differ_from_utc_date(self):
        instant = datetime(2026, 11, 30, 20, tzinfo=datetime_timezone.utc)
        with timezone.override("Asia/Colombo"), patch("django.utils.timezone.now", return_value=instant):
            result = calculate_expiry(date(2026, 12, 1))
        self.assertEqual(result.remaining_days, 0)
        self.assertEqual(result.expiry_status, ExpiryStatus.EXPIRING_SOON)

    def test_explicit_reference_does_not_read_clock(self):
        with patch("django.utils.timezone.localdate", side_effect=AssertionError("Unexpected clock access")):
            self.assertEqual(calculate_expiry(date(2027, 1, 1), date(2026, 12, 1)).remaining_days, 31)

    def test_reference_context_resets_after_nested_scope_and_exception(self):
        with patch("django.utils.timezone.localdate", return_value=date(2026, 12, 1)):
            with using_reference_date(date(2027, 1, 1)):
                self.assertEqual(reference_date(), date(2027, 1, 1))
                with self.assertRaises(RuntimeError):
                    with using_reference_date(date(2028, 1, 1)):
                        self.assertEqual(reference_date(), date(2028, 1, 1))
                        raise RuntimeError("test")
                self.assertEqual(reference_date(), date(2027, 1, 1))
            self.assertEqual(reference_date(), date(2026, 12, 1))
