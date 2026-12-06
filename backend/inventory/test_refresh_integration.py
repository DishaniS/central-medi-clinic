"""Deterministic Phase 9 read integration; production clock/expiry engine unchanged."""
from datetime import date
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from .models import Category, PharmaceuticalItem

class RefreshIntegrationTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user('refresh-test')
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.category = Category.objects.first()
        self.warning = self.item('Warning boundary', date(2027, 3, 7))
        self.today = self.item('Today boundary', date(2026, 12, 7))

    def item(self, name, expiry):
        return PharmaceuticalItem.objects.create(category=self.category, brand_name=name,
            generic_name='Test generic', manufacturing_date=date(2025, 1, 1),
            expiry_date=expiry, remaining_expiry_units='10 boxes')

    def snapshot(self, day):
        with patch('inventory.views.timezone.localdate', return_value=day):
            summary = self.client.get('/api/items/expiry-summary/').json()
            items = self.client.get('/api/items/').json()['results']
        return summary, {item['id']: item for item in items}

    def test_warning_start_retrieves_fresh_server_classification(self):
        before, rows = self.snapshot(date(2026, 12, 6))
        self.assertEqual(rows[self.warning.pk]['expiry_status'], 'normal')
        after, rows = self.snapshot(date(2026, 12, 7))
        self.assertEqual(rows[self.warning.pk]['expiry_status'], 'expiring_soon')
        self.assertEqual(after['normal_items'], before['normal_items'] - 1)
        self.assertEqual(after['expiring_soon_items'], before['expiring_soon_items'] + 1)
        self.assertEqual(after['as_of_date'], '2026-12-07')

    def test_today_then_yesterday_and_dedicated_endpoint_agreement(self):
        current, rows = self.snapshot(date(2026, 12, 7))
        self.assertEqual(rows[self.today.pk]['remaining_days'], 0)
        self.assertEqual(rows[self.today.pk]['expiry_status'], 'expiring_soon')
        self.assertEqual(current['expiring_today_items'], 1)
        after, rows = self.snapshot(date(2026, 12, 8))
        self.assertEqual(rows[self.today.pk]['remaining_days'], -1)
        self.assertEqual(rows[self.today.pk]['expiry_status'], 'expired')
        self.assertEqual(after['expired_items'], 1)
        self.assertEqual(after['total_items'], after['normal_items'] + after['expiring_soon_items'] + after['expired_items'])
        with patch('inventory.views.timezone.localdate', return_value=date(2026, 12, 8)):
            result = self.client.get('/api/items/expired/').json()
        self.assertEqual(result['count'], 1)
        self.assertEqual(result['results'][0]['id'], self.today.pk)

    def test_list_queries_do_not_grow_per_record(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        def reads():
            with CaptureQueriesContext(connection) as queries:
                response = self.client.get('/api/items/?page_size=50')
            self.assertEqual(response.status_code, 200)
            return len(queries)
        small = reads()
        for index in range(25):
            self.item(f'Additional {index}', date(2027, 3, 7))
        self.assertEqual(reads(), small)
