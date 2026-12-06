from calendar import monthrange
from datetime import date, timedelta
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from .testing import ConditionalAPIClient as APIClient

from .expiry import ExpiryStatus, calculate_expiry, status_query, warning_upper_bound
from .models import Category, PharmaceuticalItem
from .validation import validate_and_save


TODAY = date(2026, 12, 1)
EXPIRY_FIELDS = {"remaining_days", "warning_start_date", "expiry_status"}


class ExpiryAPITests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="expiry-pharmacist", password=None)
        cls.category = Category.objects.get(name="Tablets")
        cls.other_category = Category.objects.get(name="Syrup")

    def setUp(self):
        clock = patch("django.utils.timezone.localdate", return_value=TODAY)
        self.clock = clock.start()
        self.addCleanup(clock.stop)
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.force_login(self.user)
        token = self.client.get(reverse("accounts:csrf")).json()["csrfToken"]
        self.client.credentials(HTTP_X_CSRFTOKEN=token)

    def make_item(self, expires, archived=False, brand="Expiry fixture", category=None):
        return validate_and_save(PharmaceuticalItem(
            category=category or self.category, brand_name=brand, generic_name="Test generic",
            manufacturing_date=min(date(2020, 1, 1), expires - timedelta(days=1)),
            expiry_date=expires, remaining_expiry_units="10 boxes or 300 tablets", is_archived=archived,
        ))

    def mixed(self):
        return {
            "expired": self.make_item(date(2026, 11, 25), brand="Expired"),
            "today": self.make_item(TODAY, brand="Today"),
            "tomorrow": self.make_item(TODAY + timedelta(days=1), brand="Tomorrow"),
            "boundary": self.make_item(date(2027, 3, 1), brand="Boundary"),
            "normal": self.make_item(date(2027, 3, 2), brand="Normal", category=self.other_category),
            "month_end": self.make_item(date(2027, 5, 31), brand="Month end"),
            "archived_expired": self.make_item(date(2026, 11, 1), archived=True),
            "archived_soon": self.make_item(date(2026, 12, 15), archived=True),
        }

    def get(self, endpoint="items", **params):
        return self.client.get(reverse("inventory:" + endpoint), params)

    def ids(self, response):
        self.assertEqual(response.status_code, 200, response.content)
        return [row["id"] for row in response.json()["results"]]

    def summary(self, **params):
        response = self.get("expiry-summary", **params)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def payload(self, **overrides):
        values = {"category": self.category.pk, "brand_name": "Bexitil 500", "generic_name": "Cefuroxime 500 mg", "manufacturing_date": "2026-01-15", "expiry_date": "2027-01-01", "remaining_expiry_units": "10 boxes or 300 tablets"}
        values.update(overrides)
        return values

    def detail(self, item):
        return reverse("inventory:item-detail", args=[item.pk])

    def assert_expiry_fields(self, data, expires, today=TODAY):
        info = calculate_expiry(expires, today)
        self.assertTrue(EXPIRY_FIELDS.issubset(data))
        self.assertIsInstance(data["remaining_days"], int)
        self.assertEqual(data["remaining_days"], info.remaining_days)
        self.assertEqual(data["warning_start_date"], info.warning_start_date.isoformat())
        self.assertEqual(data["expiry_status"], info.expiry_status.value)

    def test_calculated_fields_on_existing_active_and_archived_responses(self):
        items = self.mixed()
        for endpoint in ("items", "archived-items"):
            response = self.get(endpoint)
            for row in response.json()["results"]:
                self.assert_expiry_fields(row, date.fromisoformat(row["expiry_date"]))
        self.assert_expiry_fields(self.client.get(self.detail(items["today"])).json(), TODAY)

    def test_minimum_year_serialization_preserves_portable_iso_dates(self):
        item = self.make_item(date(1, 4, 1))
        row = self.client.get(self.detail(item)).json()
        self.assertEqual(row["expiry_date"], "0001-04-01")
        self.assertEqual(row["manufacturing_date"], "0001-03-31")
        self.assertEqual(row["warning_start_date"], "0001-01-01")

    def test_create_update_and_restore_immediately_recalculate_fields(self):
        created = self.client.post(reverse("inventory:items"), self.payload(), format="json")
        self.assertEqual(created.status_code, 201)
        self.assert_expiry_fields(created.json(), date(2027, 1, 1))
        item = PharmaceuticalItem.objects.get(pk=created.json()["id"])
        for method, expires, expected in (("patch", "2027-03-02", "normal"), ("put", "2026-11-25", "expired")):
            data = {"expiry_date": expires} if method == "patch" else self.payload(expiry_date=expires)
            result = getattr(self.client, method)(self.detail(item), data, format="json")
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json()["expiry_status"], expected)
            self.assert_expiry_fields(result.json(), date.fromisoformat(expires))
        self.assertEqual(self.client.delete(self.detail(item)).status_code, 204)
        restored = self.client.post(reverse("inventory:restore-item", args=[item.pk]), {}, format="json")
        self.assert_expiry_fields(restored.json(), date(2026, 11, 25))

    def test_calculated_fields_rejected_on_post_put_and_patch(self):
        item = self.make_item(date(2027, 1, 1))
        for method in ("post", "put", "patch"):
            for field, value in {"remaining_days": 999, "warning_start_date": "2020-01-01", "expiry_status": "normal"}.items():
                data = {field: value} if method == "patch" else self.payload(**{field: value})
                endpoint = reverse("inventory:items") if method == "post" else self.detail(item)
                with self.subTest(method=method, field=field):
                    response = getattr(self.client, method)(endpoint, data, format="json")
                    self.assertEqual(response.status_code, 400)
                    self.assertEqual(response.json()["code"], "validation_error")
                    self.assertIn(field, response.json()["errors"])
        item.refresh_from_db()
        self.assertEqual(item.expiry_date, date(2027, 1, 1))

    def test_inactive_category_and_archived_status_remain_dynamic(self):
        item = self.make_item(date(2027, 1, 1))
        self.category.is_active = False
        validate_and_save(self.category)
        self.assertEqual(self.client.get(self.detail(item)).json()["category_name"], "Tablets")
        self.client.delete(self.detail(item))
        row = self.get("archived-items").json()["results"][0]
        self.assert_expiry_fields(row, item.expiry_date)
        self.assertEqual(self.summary()["total_items"], 0)

    def test_serialization_calculates_once_per_item_without_n_plus_one(self):
        for offset in range(11):
            self.make_item(TODAY + timedelta(days=offset))
        self.client.force_authenticate(user=self.user)
        with patch("inventory.serializers.calculate_expiry", wraps=calculate_expiry) as calculation:
            with self.assertNumQueries(2):
                response = self.get()
            self.assertEqual(calculation.call_count, 11)
        self.assertEqual(len(response.json()["results"]), 11)

    def test_status_filters_classify_active_rows_and_keep_archives_separate(self):
        items = self.mixed()
        expected = {"expired": [items["expired"].pk], "expiring_soon": [items[key].pk for key in ("today", "tomorrow", "boundary")], "normal": [items[key].pk for key in ("normal", "month_end")]}
        for status, ids in expected.items():
            with self.subTest(status=status):
                result = self.get(expiry_status=status)
                self.assertEqual(self.ids(result), ids)
                self.assertEqual(result.json()["count"], len(ids))
                self.assertTrue(all(row["expiry_status"] == status for row in result.json()["results"]))
        self.assertEqual(self.ids(self.get("archived-items", expiry_status="expired")), [items["archived_expired"].pk])
        self.assertEqual(self.ids(self.get("archived-items", expiry_status="expiring_soon")), [items["archived_soon"].pk])

    def test_invalid_and_blank_status_are_field_errors(self):
        for endpoint in ("items", "archived-items", "expired-items", "expiring-soon-items"):
            for value in ("", " ", "unknown", "EXPIRED", "expires_today"):
                with self.subTest(endpoint=endpoint, value=value):
                    response = self.get(endpoint, expiry_status=value)
                    self.assertEqual(response.status_code, 400)
                    self.assertIn("expiry_status", response.json()["errors"])

    def test_status_combines_with_search_category_ordering_pagination(self):
        self.mixed()
        result = self.get(search="Test generic", category=self.category.pk, expiry_status="expiring_soon", ordering="-expiry_date", page_size=1)
        self.assertEqual(result.json()["count"], 3)
        self.assertEqual(result.json()["results"][0]["brand_name"], "Boundary")
        query = parse_qs(urlsplit(result.json()["next"]).query)
        self.assertEqual(query["expiry_status"], ["expiring_soon"])
        self.assertEqual(query["search"], ["Test generic"])
        self.assertEqual(query["category"], [str(self.category.pk)])
        second = self.client.get(result.json()["next"]).json()
        self.assertEqual(second["results"][0]["brand_name"], "Tomorrow")

    def test_dedicated_endpoints_default_order_and_expiry_today(self):
        items = self.mixed()
        self.assertEqual(self.ids(self.get("expiring-soon-items")), [items[key].pk for key in ("today", "tomorrow", "boundary")])
        self.assertEqual(self.ids(self.get("expired-items")), [items["expired"].pk])
        self.assertLess(self.get("expired-items").json()["results"][0]["remaining_days"], 0)
        self.assertEqual(self.get("expiring-soon-items").json()["results"][0]["remaining_days"], 0)

    def test_dedicated_filters_order_and_pagination(self):
        self.mixed()
        result = self.get("expiring-soon-items", search="Test generic", category=self.category.pk, ordering="-expiry_date", page_size=1)
        self.assertEqual(result.json()["count"], 3)
        self.assertEqual(result.json()["results"][0]["brand_name"], "Boundary")
        self.assertTrue(result.json()["next"].startswith("/api/items/expiring-soon/?"))

    def test_dedicated_endpoints_accept_matching_and_reject_conflicting_status(self):
        for endpoint, expected in (("expired-items", "expired"), ("expiring-soon-items", "expiring_soon")):
            self.assertEqual(self.get(endpoint, expiry_status=expected).status_code, 200)
            for status in set(ExpiryStatus) - {ExpiryStatus(expected)}:
                with self.subTest(endpoint=endpoint, status=status):
                    result = self.get(endpoint, expiry_status=status)
                    self.assertEqual(result.status_code, 400)
                    self.assertIn("expiry_status", result.json()["errors"])

    def test_empty_dedicated_lists_are_valid(self):
        for endpoint in ("expired-items", "expiring-soon-items"):
            self.assertEqual(self.get(endpoint).json(), {"count": 0, "next": None, "previous": None, "results": []})

    def test_summary_empty(self):
        self.assertEqual(self.summary(), {"as_of_date": TODAY.isoformat(), "warning_months": 3, "total_items": 0, "normal_items": 0, "expiring_soon_items": 0, "expired_items": 0, "expiring_today_items": 0})

    def test_summary_mixed_and_partition_invariants_match_filtered_counts(self):
        self.mixed()
        result = self.summary()
        self.assertEqual(result, {"as_of_date": TODAY.isoformat(), "warning_months": 3, "total_items": 6, "normal_items": 2, "expiring_soon_items": 3, "expired_items": 1, "expiring_today_items": 1})
        self.assertEqual(result["total_items"], result["normal_items"] + result["expiring_soon_items"] + result["expired_items"])
        self.assertLessEqual(result["expiring_today_items"], result["expiring_soon_items"])
        for status, field in (("normal", "normal_items"), ("expiring_soon", "expiring_soon_items"), ("expired", "expired_items")):
            self.assertEqual(self.get(expiry_status=status).json()["count"], result[field])
        self.assertTrue(all(isinstance(value, int) and value >= 0 for key, value in result.items() if key not in ("as_of_date",)))

    def test_summary_ignores_all_list_query_parameters(self):
        self.mixed()
        expected = self.summary()
        self.assertEqual(self.summary(search="no match", category=9999, ordering="invalid", page=99, page_size=0, expiry_status="expired", as_of_date="1900-01-01"), expected)

    def test_summary_archive_restore_and_edit_effects(self):
        item = self.make_item(TODAY)
        self.assertEqual(self.summary()["expiring_today_items"], 1)
        self.client.delete(self.detail(item))
        self.assertEqual(self.summary()["total_items"], 0)
        self.client.post(reverse("inventory:restore-item", args=[item.pk]), {}, format="json")
        self.assertEqual(self.summary()["expiring_today_items"], 1)
        self.client.patch(self.detail(item), {"expiry_date": "2027-03-02"}, format="json")
        result = self.summary()
        self.assertEqual(result["normal_items"], 1)
        self.assertEqual(result["expiring_soon_items"], 0)
        self.assertEqual(result["expiring_today_items"], 0)

    def test_date_transitions_change_status_and_counts_without_database_writes(self):
        item = self.make_item(date(2027, 1, 1))
        before = list(PharmaceuticalItem.objects.values())
        for today, expected in [(date(2026, 9, 30), "normal"), (date(2026, 10, 1), "expiring_soon"), (date(2027, 1, 1), "expiring_soon"), (date(2027, 1, 2), "expired")]:
            self.clock.return_value = today
            with self.subTest(today=today):
                data = self.client.get(self.detail(item)).json()
                self.assertEqual(data["expiry_status"], expected)
                self.assertEqual(self.summary()[expected + "_items"], 1)
                self.assertEqual(self.summary()["expiring_today_items"], int(today == item.expiry_date))
        self.assertEqual(list(PharmaceuticalItem.objects.values()), before)

    def test_each_get_request_reads_local_date_once_and_reuses_snapshot(self):
        self.mixed()
        for endpoint in ("items", "archived-items", "expiring-soon-items", "expired-items", "expiry-summary"):
            self.clock.reset_mock()
            self.clock.side_effect = [TODAY, TODAY + timedelta(days=1)]
            with self.subTest(endpoint=endpoint):
                result = self.get(endpoint)
                self.assertEqual(result.status_code, 200)
                self.assertEqual(self.clock.call_count, 1)
                if endpoint == "expiry-summary":
                    self.assertEqual(result.json()["as_of_date"], TODAY.isoformat())
                else:
                    for row in result.json()["results"]:
                        self.assert_expiry_fields(row, date.fromisoformat(row["expiry_date"]))
        self.clock.side_effect = None

    def test_post_validation_and_serialization_share_one_reference_date(self):
        self.clock.reset_mock()
        self.clock.side_effect = [TODAY, TODAY + timedelta(days=1)]
        response = self.client.post(reverse("inventory:items"), self.payload(manufacturing_date=TODAY.isoformat()), format="json")
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(self.clock.call_count, 1)
        self.assert_expiry_fields(response.json(), date(2027, 1, 1))
        self.clock.side_effect = None

    def test_clients_cannot_override_reference_date(self):
        self.make_item(TODAY)
        response = self.get(reference_date="2099-01-01", as_of_date="1900-01-01")
        self.assertEqual(response.json()["results"][0]["remaining_days"], 0)

    def test_summary_is_single_aggregate_query(self):
        self.mixed()
        self.client.force_authenticate(user=self.user)
        with self.assertNumQueries(1):
            result = self.get("expiry-summary")
        self.assertEqual(result.json()["total_items"], 6)

    def test_new_get_requests_do_not_change_pharmaceutical_records(self):
        self.mixed()
        before = list(PharmaceuticalItem.objects.values())
        for endpoint in ("expiring-soon-items", "expired-items", "expiry-summary"):
            self.assertEqual(self.get(endpoint).status_code, 200)
        self.assertEqual(list(PharmaceuticalItem.objects.values()), before)

    def test_all_new_endpoints_reject_anonymous_invalid_expired_and_inactive_sessions(self):
        endpoints = ("expiring-soon-items", "expired-items", "expiry-summary")
        for scenario in ("anonymous", "invalid", "expired", "inactive"):
            self.client.force_login(self.user)
            if scenario == "anonymous":
                self.client.logout()
            elif scenario == "invalid":
                self.client.cookies[settings.SESSION_COOKIE_NAME] = "unrecognized"
            elif scenario == "expired":
                Session.objects.filter(session_key=self.client.session.session_key).update(expire_date=timezone.now() - timedelta(seconds=1))
            else:
                self.user.is_active = False
                self.user.save(update_fields=["is_active"])
            for endpoint in endpoints:
                with self.subTest(scenario=scenario, endpoint=endpoint):
                    result = self.get(endpoint)
                    self.assertEqual(result.status_code, 403)
                    self.assertEqual(result.json()["code"], "authentication_required")
                    self.assertIn("no-store", result["Cache-Control"])

    def test_active_nonstaff_access_and_no_store_on_success_and_errors(self):
        self.assertFalse(self.user.is_staff)
        for endpoint in ("expiring-soon-items", "expired-items", "expiry-summary"):
            result = self.get(endpoint)
            self.assertEqual(result.status_code, 200)
            self.assertIn("private", result["Cache-Control"])
            self.assertIn("no-store", result["Cache-Control"])
        self.assertIn("no-store", self.get("expired-items", expiry_status="normal")["Cache-Control"])

    def test_new_endpoints_are_read_only(self):
        for endpoint in ("expiring-soon-items", "expired-items", "expiry-summary"):
            for method in ("post", "put", "patch", "delete"):
                with self.subTest(endpoint=endpoint, method=method):
                    result = getattr(self.client, method)(reverse("inventory:" + endpoint), {}, format="json")
                    self.assertEqual(result.status_code, 405)
                    self.assertEqual(result.json()["code"], "method_not_allowed")

    def test_database_ranges_agree_with_per_item_classification_across_month_ends(self):
        self.client.force_authenticate(user=self.user)
        # Historical fixtures deliberately use the ORM in the isolated test DB.
        # Their dates are valid; the broad range tests date-query portability.
        for year in (2000, 2026, 2027, 2028, 2100, 9999):
            for month in range(1, 13):
                last = monthrange(year, month)[1]
                for day in sorted({27, 28, last - 1, last}):
                    today = date(year, month, day)
                    upper = warning_upper_bound(today)
                    dates = {today - timedelta(days=1), today, upper}
                    if upper < date.max:
                        dates.add(upper + timedelta(days=1))
                    rows = []
                    for expires in sorted(dates):
                        rows.append(PharmaceuticalItem.objects.create(category=self.category, brand_name="Range comparison", generic_name="Fixture", manufacturing_date=date(1, 1, 1), expiry_date=expires, remaining_expiry_units="0 tablets"))
                    pks = [row.pk for row in rows]
                    for status in ExpiryStatus:
                        expected = {row.pk for row in rows if calculate_expiry(row.expiry_date, today).expiry_status == status}
                        actual = set(PharmaceuticalItem.objects.filter(pk__in=pks).filter(status_query(status, today)).values_list("pk", flat=True))
                        self.assertEqual(actual, expected, (today, status))

    def test_february_to_may_edge_cases_through_actual_api(self):
        for today, near, normal in [
            (date(2027, 2, 28), date(2027, 5, 31), date(2027, 6, 1)),
            (date(2027, 2, 27), date(2027, 5, 27), date(2027, 5, 28)),
            (date(2028, 2, 29), date(2028, 5, 31), date(2028, 6, 1)),
        ]:
            self.clock.return_value = today
            included = self.make_item(near)
            excluded = self.make_item(normal)
            with self.subTest(today=today):
                ids = self.ids(self.get("expiring-soon-items"))
                self.assertIn(included.pk, ids)
                self.assertNotIn(excluded.pk, ids)
