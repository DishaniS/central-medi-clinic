from datetime import date, datetime, timedelta, timezone as datetime_timezone
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from django.utils.crypto import get_random_string
from .testing import ConditionalAPIClient as APIClient

from .models import Category, PharmaceuticalItem
from .validation import validate_and_save


TODAY = date(2026, 12, 1)
WRITABLE = ["category", "brand_name", "generic_name", "manufacturing_date", "expiry_date", "remaining_expiry_units"]
PUBLIC_FIELDS = set(WRITABLE + [
    "id", "category_name", "created_at", "updated_at", "is_archived",
    "remaining_days", "warning_start_date", "expiry_status", "record_version",
])


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class InventoryAPITests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.password = get_random_string(32)
        cls.user = get_user_model().objects.create_user(username="api-pharmacist", password=cls.password)
        cls.tablets = Category.objects.get(name="Tablets")
        cls.syrup = Category.objects.get(name="Syrup")

    def setUp(self):
        clock = patch("inventory.models.timezone.localdate", return_value=TODAY)
        clock.start()
        self.addCleanup(clock.stop)
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.force_login(self.user)
        self.csrf()

    def csrf(self):
        token = self.client.get(reverse("accounts:csrf")).json()
        self.client.credentials(HTTP_X_CSRFTOKEN=token["csrfToken"])

    def payload(self, **overrides):
        values = {
            "category": self.tablets.pk, "brand_name": "Bexitil 500",
            "generic_name": "Cefuroxime 500 mg", "manufacturing_date": "2026-01-15",
            "expiry_date": "2027-01-01", "remaining_expiry_units": "10 boxes or 300 tablets",
        }
        values.update(overrides)
        return values

    def item(self, **overrides):
        values = self.payload(**overrides)
        values["category_id"] = values.pop("category")
        return validate_and_save(PharmaceuticalItem(**values))

    def detail(self, item):
        return reverse("inventory:item-detail", args=[item.pk])

    def restore(self, item):
        return reverse("inventory:restore-item", args=[item.pk])

    def create(self, **values):
        return self.client.post(reverse("inventory:items"), self.payload(**values), format="json")

    def field_error(self, response, field):
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(response.json()["code"], "validation_error")
        self.assertIn(field, response.json()["errors"])

    def ids(self, response):
        self.assertEqual(response.status_code, 200, response.content)
        return [item["id"] for item in response.json()["results"]]

    def test_categories_return_eight_ordered_active_unpaginated_public_fields(self):
        response = self.client.get(reverse("inventory:categories"))
        self.assertEqual(response.status_code, 200)
        rows = response.json()
        self.assertIsInstance(rows, list)
        self.assertEqual([row["name"] for row in rows], ["Syrup", "Tablets", "IV", "Milk Powders", "Sachets", "Cream", "Lotions", "Shampoo"])
        self.assertEqual([row["display_order"] for row in rows], list(range(1, 9)))
        self.assertTrue(all(set(row) == {"id", "name", "display_order"} for row in rows))
        self.assertFalse(self.user.is_staff)

    def test_categories_exclude_inactive_and_sort_name_for_equal_order(self):
        self.tablets.is_active = False
        validate_and_save(self.tablets)
        alpha = validate_and_save(Category(name="Alpha test", display_order=0))
        beta = validate_and_save(Category(name="Beta test", display_order=0))
        rows = self.client.get(reverse("inventory:categories")).json()
        self.assertEqual([row["id"] for row in rows[:2]], [alpha.pk, beta.pk])
        self.assertNotIn(self.tablets.pk, [row["id"] for row in rows])

    def test_category_writes_are_method_not_allowed(self):
        for method in ("post", "put", "patch", "delete"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(reverse("inventory:categories"), {}, format="json")
                self.assertEqual(response.status_code, 405)
                self.assertEqual(response.json()["code"], "method_not_allowed")

    def test_confirmed_sample_create_and_response_persist(self):
        response = self.create()
        self.assertEqual(response.status_code, 201, response.content)
        data = response.json()
        self.assertEqual(set(data), PUBLIC_FIELDS)
        self.assertEqual(data["category_name"], "Tablets")
        self.assertFalse(data["is_archived"])
        item = PharmaceuticalItem.objects.get(pk=data["id"])
        self.assertEqual(item.brand_name, "Bexitil 500")
        self.assertEqual(item.category_id, self.tablets.pk)
        self.assertEqual(item.remaining_expiry_units, "10 boxes or 300 tablets")
        for field in ("created_at", "updated_at"):
            self.assertIsNotNone(datetime.fromisoformat(data[field].replace("Z", "+00:00")).tzinfo)

    def test_create_requires_all_six_fields(self):
        for field in WRITABLE:
            values = self.payload()
            values.pop(field)
            with self.subTest(field=field):
                self.field_error(self.client.post(reverse("inventory:items"), values, format="json"), field)
        self.assertEqual(PharmaceuticalItem.objects.count(), 0)

    def test_create_rejects_null_blank_and_whitespace(self):
        for field in WRITABLE:
            with self.subTest(field=field):
                self.field_error(self.create(**{field: None}), field)
        for field in ("brand_name", "generic_name", "remaining_expiry_units"):
            for value in ("", " \n\t "):
                with self.subTest(field=field, value=value):
                    self.field_error(self.create(**{field: value}), field)

    def test_text_normalization_and_max_lengths(self):
        response = self.create(brand_name="  Bexitil 500 ", generic_name=" Cefuroxime 500 mg\t", remaining_expiry_units=" 10 boxes or 300 tablets\n")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["brand_name"], "Bexitil 500")
        self.assertEqual(response.json()["generic_name"], "Cefuroxime 500 mg")
        self.assertEqual(response.json()["remaining_expiry_units"], "10 boxes or 300 tablets")
        for field in ("brand_name", "generic_name", "remaining_expiry_units"):
            with self.subTest(field=field):
                self.field_error(self.create(**{field: "x" * 256}), field)
                self.assertEqual(self.create(**{field: "  " + "x" * 255 + "  "}).status_code, 201)

    def test_invalid_categories_are_field_errors(self):
        for category in (999999, 0, -1, "invalid", 2.5, {}, [], True):
            with self.subTest(category=category):
                self.field_error(self.create(category=category), "category")

    def test_new_inactive_category_is_rejected(self):
        self.tablets.is_active = False
        validate_and_save(self.tablets)
        self.field_error(self.create(), "category")

    def test_future_manufacture_rejected(self):
        self.field_error(self.create(manufacturing_date="2026-12-02"), "manufacturing_date")

    def test_before_and_equal_expiry_rejected(self):
        for expires in ("2026-01-14", "2026-01-15"):
            with self.subTest(expires=expires):
                self.field_error(self.create(expiry_date=expires), "expiry_date")

    def test_date_formats_and_impossible_dates_rejected(self):
        for field in ("manufacturing_date", "expiry_date"):
            for value in ("01/15/2026", "2026-1-15", "2026-02-30", "invalid", 42, {}, []):
                with self.subTest(field=field, value=value):
                    self.field_error(self.create(**{field: value}), field)

    def test_expired_records_flexible_units_and_duplicate_brands_allowed(self):
        for units in ("10 boxes", "300 tablets", "10 boxes or 300 tablets", "20 bottles", "15 tubes", "50 sachets", "0 tablets"):
            with self.subTest(units=units):
                response = self.create(expiry_date="2026-02-01", remaining_expiry_units=units)
                self.assertEqual(response.status_code, 201)
                self.assertEqual(response.json()["remaining_expiry_units"], units)
        self.assertEqual(PharmaceuticalItem.objects.filter(brand_name="Bexitil 500").count(), 7)

    def test_server_managed_and_unknown_fields_rejected_on_create(self):
        for field, value in {"id": 999, "category_name": "Other", "created_at": "2020-01-01T00:00:00Z", "updated_at": "2020-01-01T00:00:00Z", "is_archived": True, "unsupported_field": "not allowed"}.items():
            with self.subTest(field=field):
                self.field_error(self.create(**{field: value}), field)
        self.assertEqual(PharmaceuticalItem.objects.count(), 0)

    def test_empty_inventory_pagination(self):
        self.assertEqual(self.client.get(reverse("inventory:items")).json(), {"count": 0, "next": None, "previous": None, "results": []})

    def test_default_ordering_and_archived_exclusion(self):
        later = self.item(expiry_date="2027-02-01")
        zulu = self.item(brand_name="Zulu")
        alpha1 = self.item(brand_name="Alpha")
        alpha2 = self.item(brand_name="Alpha")
        self.item(is_archived=True, expiry_date="2026-02-01")
        response = self.client.get(reverse("inventory:items"))
        self.assertEqual(self.ids(response), [alpha1.pk, alpha2.pk, zulu.pk, later.pk])
        self.assertTrue(all(row["category_name"] == "Tablets" for row in response.json()["results"]))

    def test_detail_and_missing_or_archived_items(self):
        item = self.item()
        self.assertEqual(self.client.get(self.detail(item)).json()["id"], item.pk)
        for pk in (999999, self.item(is_archived=True).pk, 10 ** 30):
            with self.subTest(pk=pk):
                response = self.client.get(reverse("inventory:item-detail", args=[pk]))
                self.assertEqual(response.status_code, 404)
                self.assertEqual(response.json(), {"detail": "Pharmaceutical item not found.", "code": "not_found"})

    def test_put_full_update_preserves_identity_and_creation_timestamp(self):
        item = self.item()
        old_created = item.created_at
        response = self.client.put(self.detail(item), self.payload(brand_name="Updated", category=self.syrup.pk), format="json")
        self.assertEqual(response.status_code, 200)
        item.refresh_from_db()
        self.assertEqual(item.pk, response.json()["id"])
        self.assertEqual(item.created_at, old_created)
        self.assertEqual(item.brand_name, "Updated")
        self.assertEqual(response.json()["category_name"], "Syrup")

    def test_put_requires_each_writable_field(self):
        item = self.item()
        for field in WRITABLE:
            payload = self.payload()
            payload.pop(field)
            with self.subTest(field=field):
                self.field_error(self.client.put(self.detail(item), payload, format="json"), field)

    def test_patch_preserves_omitted_fields_and_normalizes_text(self):
        item = self.item()
        original = self.client.get(self.detail(item)).json()
        response = self.client.patch(self.detail(item), {"remaining_expiry_units": " 5 boxes "}, format="json")
        self.assertEqual(response.status_code, 200)
        updated = response.json()
        self.assertEqual(updated["remaining_expiry_units"], "5 boxes")
        for field in PUBLIC_FIELDS - {"remaining_expiry_units", "updated_at", "record_version"}:
            self.assertEqual(updated[field], original[field])

    def test_patch_requires_at_least_one_writable_field(self):
        self.field_error(self.client.patch(self.detail(self.item()), {}, format="json"), "non_field_errors")

    def test_partial_dates_validate_complete_result_without_persisting_other_changes(self):
        item = self.item()
        for changes, field in (({"expiry_date": "2026-01-15", "brand_name": "Invalid change"}, "expiry_date"), ({"manufacturing_date": "2027-01-01"}, "manufacturing_date")):
            with self.subTest(changes=changes):
                self.field_error(self.client.patch(self.detail(item), changes, format="json"), field)
        item.refresh_from_db()
        self.assertEqual(item.brand_name, "Bexitil 500")
        self.assertEqual(item.expiry_date, date(2027, 1, 1))

    def test_patch_manufacture_rechecks_existing_expiry(self):
        item = self.item(expiry_date="2026-03-01")
        self.field_error(self.client.patch(self.detail(item), {"manufacturing_date": "2026-03-02"}, format="json"), "expiry_date")

    def test_existing_inactive_category_can_be_read_and_retained_on_put_and_patch(self):
        item = self.item()
        self.tablets.is_active = False
        validate_and_save(self.tablets)
        self.assertEqual(self.client.get(self.detail(item)).json()["category_name"], "Tablets")
        self.assertEqual(self.client.patch(self.detail(item), {"brand_name": "Edited"}, format="json").status_code, 200)
        self.assertEqual(self.client.put(self.detail(item), self.payload(), format="json").status_code, 200)

    def test_reassigning_an_inactive_category_fails(self):
        item = self.item()
        self.syrup.is_active = False
        validate_and_save(self.syrup)
        self.field_error(self.client.patch(self.detail(item), {"category": self.syrup.pk}, format="json"), "category")
        item.refresh_from_db()
        self.assertEqual(item.category_id, self.tablets.pk)

    def test_archived_items_cannot_be_edited(self):
        item = self.item(is_archived=True)
        for method in ("put", "patch"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(self.detail(item), self.payload(), format="json")
                self.assertEqual(response.status_code, 404)

    def test_readonly_fields_cannot_change_through_put_or_patch(self):
        item = self.item()
        for method in ("put", "patch"):
            for field, value in {"is_archived": True, "id": 999, "created_at": "2020-01-01T00:00:00Z", "updated_at": "2020-01-01T00:00:00Z", "category_name": "Other"}.items():
                payload = self.payload() if method == "put" else {}
                payload[field] = value
                with self.subTest(method=method, field=field):
                    self.field_error(getattr(self.client, method)(self.detail(item), payload, format="json"), field)
        item.refresh_from_db()
        self.assertFalse(item.is_archived)

    def test_archive_preserves_original_information_and_is_not_permanent_delete(self):
        item = self.item()
        before = self.client.get(self.detail(item)).json()
        response = self.client.delete(self.detail(item))
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response.content, b"")
        item.refresh_from_db()
        self.assertTrue(item.is_archived)
        self.assertEqual(self.client.get(self.detail(item)).status_code, 404)
        self.assertEqual(self.ids(self.client.get(reverse("inventory:items"))), [])
        archived = self.client.get(reverse("inventory:archived-items")).json()["results"][0]
        for field in PUBLIC_FIELDS - {"is_archived", "updated_at", "record_version"}:
            self.assertEqual(archived[field], before[field])
        self.assertEqual(self.client.delete(self.detail(item)).status_code, 404)

    def test_restore_returns_to_active_list_and_preserves_data(self):
        item = self.item(is_archived=True, expiry_date="2026-02-01")
        self.tablets.is_active = False
        validate_and_save(self.tablets)
        response = self.client.post(self.restore(item), {}, format="json")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertFalse(response.json()["is_archived"])
        self.assertEqual(response.json()["category"], self.tablets.pk)
        self.assertEqual(response.json()["remaining_expiry_units"], "10 boxes or 300 tablets")
        self.assertEqual(self.ids(self.client.get(reverse("inventory:items"))), [item.pk])
        self.assertEqual(self.ids(self.client.get(reverse("inventory:archived-items"))), [])

    def test_restore_missing_or_active_is_not_found(self):
        active = self.item()
        for pk in (active.pk, 999999):
            with self.subTest(pk=pk):
                self.assertEqual(self.client.post(reverse("inventory:restore-item", args=[pk]), {}, format="json").status_code, 404)

    def test_restore_does_not_accept_item_fields(self):
        item = self.item(is_archived=True)
        self.field_error(self.client.post(self.restore(item), {"brand_name": "Changed"}, format="json"), "non_field_errors")
        item.refresh_from_db()
        self.assertTrue(item.is_archived)

    def test_restore_invalid_existing_state_fails_atomically(self):
        item = self.item(is_archived=True)
        # Deliberately bypass application validation inside the test database.
        PharmaceuticalItem.objects.filter(pk=item.pk).update(manufacturing_date=TODAY + timedelta(days=1), expiry_date=TODAY + timedelta(days=2))
        self.field_error(self.client.post(self.restore(item), {}, format="json"), "manufacturing_date")
        item.refresh_from_db()
        self.assertTrue(item.is_archived)

    def test_lifecycle_and_updates_advance_timestamp_only(self):
        item = self.item()
        original = item.created_at
        timestamps = [item.updated_at + timedelta(hours=hour) for hour in (1, 2, 3)]
        with patch("django.utils.timezone.now", return_value=timestamps[0]):
            self.client.patch(self.detail(item), {"brand_name": "Changed"}, format="json")
        item.refresh_from_db()
        self.assertEqual(item.updated_at, timestamps[0])
        with patch("django.utils.timezone.now", return_value=timestamps[1]):
            self.client.delete(self.detail(item))
        item.refresh_from_db()
        self.assertEqual(item.updated_at, timestamps[1])
        with patch("django.utils.timezone.now", return_value=timestamps[2]):
            self.client.post(self.restore(item), {}, format="json")
        item.refresh_from_db()
        self.assertEqual(item.updated_at, timestamps[2])
        self.assertEqual(item.created_at, original)

    def test_search_brand_generic_partial_case_and_whitespace(self):
        item = self.item()
        other = self.item(brand_name="Other", generic_name="Another medicine")
        self.item(is_archived=True)
        for search in ("bEXi", "furoX", "  Bexitil  "):
            with self.subTest(search=search):
                self.assertEqual(self.ids(self.client.get(reverse("inventory:items"), {"search": search})), [item.pk])
        for search in ("", " \t "):
            self.assertEqual(set(self.ids(self.client.get(reverse("inventory:items"), {"search": search}))), {item.pk, other.pk})
        self.assertEqual(self.ids(self.client.get(reverse("inventory:items"), {"search": "No match"})), [])

    def test_archived_search_filter_order_and_pagination(self):
        first = self.item(is_archived=True)
        second = self.item(is_archived=True, expiry_date="2027-02-01")
        self.item(is_archived=True, category=self.syrup.pk)
        self.item()
        response = self.client.get(reverse("inventory:archived-items"), {"search": "cefuro", "category": self.tablets.pk, "ordering": "-expiry_date", "page_size": 1})
        self.assertEqual(self.ids(response), [second.pk])
        self.assertEqual(response.json()["count"], 2)
        self.assertEqual(self.ids(self.client.get(response.json()["next"])), [first.pk])

    def test_category_filter_includes_existing_inactive_references(self):
        item = self.item()
        self.item(category=self.syrup.pk)
        self.item(is_archived=True)
        self.tablets.is_active = False
        validate_and_save(self.tablets)
        self.assertEqual(self.ids(self.client.get(reverse("inventory:items"), {"category": self.tablets.pk})), [item.pk])

    def test_malformed_or_nonpositive_category_filters_rejected_on_both_lists(self):
        for endpoint in ("inventory:items", "inventory:archived-items"):
            for value in ("", "abc", "1.5", "-1", "0", "1 OR 1=1", "+2"):
                with self.subTest(endpoint=endpoint, value=value):
                    self.field_error(self.client.get(reverse(endpoint), {"category": value}), "category")

    def test_valid_nonexistent_category_ids_return_empty_including_large_ids(self):
        for value in ("999999", "9" * 100):
            with self.subTest(value=value):
                self.assertEqual(self.ids(self.client.get(reverse("inventory:items"), {"category": value})), [])

    def test_combined_search_category_order_and_page_count(self):
        first = self.item(brand_name="Zulu")
        second = self.item(brand_name="Alpha")
        self.item(category=self.syrup.pk)
        self.item(generic_name="Different")
        response = self.client.get(reverse("inventory:items"), {"search": "Cefuro", "category": self.tablets.pk, "ordering": "brand_name", "page_size": 1})
        self.assertEqual(response.json()["count"], 2)
        self.assertEqual(self.ids(response), [second.pk])
        self.assertEqual(self.ids(self.client.get(response.json()["next"])), [first.pk])

    def test_supported_ascending_and_descending_ordering(self):
        early = self.item(brand_name="Alpha", generic_name="Alpha", manufacturing_date="2026-01-01")
        late = self.item(brand_name="Zulu", generic_name="Zulu", manufacturing_date="2026-02-01", expiry_date="2027-02-01")
        for field in ("expiry_date", "brand_name", "generic_name", "manufacturing_date", "created_at", "updated_at"):
            with self.subTest(field=field):
                self.assertEqual(self.ids(self.client.get(reverse("inventory:items"), {"ordering": field})), [early.pk, late.pk])
                self.assertEqual(self.ids(self.client.get(reverse("inventory:items"), {"ordering": "-" + field})), [late.pk, early.pk])

    def test_unsupported_ordering_is_rejected(self):
        for value in ("id", "category__name", "is_archived", "password", "", "expiry_date,", "--expiry_date", "expiry_date,-id"):
            with self.subTest(value=value):
                self.field_error(self.client.get(reverse("inventory:items"), {"ordering": value}), "ordering")

    def test_multi_field_ordering_and_deterministic_ties(self):
        first = self.item()
        second = self.item()
        zulu = self.item(brand_name="Zulu")
        self.assertEqual(self.ids(self.client.get(reverse("inventory:items"), {"ordering": "-expiry_date,-brand_name"})), [zulu.pk, first.pk, second.pk])

    def test_default_custom_and_capped_page_sizes(self):
        for index in range(105):
            self.item(brand_name=f"Item {index:03}")
        default = self.client.get(reverse("inventory:items")).json()
        self.assertEqual(len(default["results"]), 20)
        self.assertEqual(default["count"], 105)
        for size, expected in ((7, 7), (100, 100), (101, 100), ("9" * 100, 100)):
            with self.subTest(size=size):
                self.assertEqual(len(self.client.get(reverse("inventory:items"), {"page_size": size}).json()["results"]), expected)

    def test_invalid_page_and_size_are_field_errors(self):
        for field in ("page", "page_size"):
            for value in ("", "0", "-1", "abc", "1.5", "last"):
                with self.subTest(field=field, value=value):
                    self.field_error(self.client.get(reverse("inventory:items"), {field: value}), field)

    def test_nonexistent_positive_page_is_not_found(self):
        for page in (2, "9" * 100):
            response = self.client.get(reverse("inventory:items"), {"page": page})
            self.assertEqual(response.status_code, 404)
            self.assertEqual(response.json()["code"], "not_found")

    def test_relative_pagination_links_preserve_params_and_stable_order(self):
        items = [self.item() for _ in range(5)]
        params = {"search": "Cefuro", "category": self.tablets.pk, "ordering": "expiry_date", "page_size": 2}
        first = self.client.get(reverse("inventory:items"), params).json()
        self.assertIsNone(first["previous"])
        self.assertTrue(first["next"].startswith("/api/items/?"))
        parts = urlsplit(first["next"])
        self.assertEqual(parts.netloc, "")
        query = parse_qs(parts.query)
        for field, value in params.items():
            self.assertEqual(query[field], [str(value)])
        second = self.client.get(first["next"]).json()
        self.assertTrue(second["previous"].startswith("/api/items/?"))
        third = self.client.get(second["next"]).json()
        self.assertIsNone(third["next"])
        ids = [row["id"] for page in (first, second, third) for row in page["results"]]
        self.assertEqual(ids, [item.pk for item in items])

    def test_all_endpoints_reject_anonymous_sessions(self):
        active = self.item()
        archived = self.item(is_archived=True)
        self.client.logout()
        for method, url, data in (("get", reverse("inventory:categories"), None), ("get", reverse("inventory:items"), None), ("post", reverse("inventory:items"), self.payload()), ("get", self.detail(active), None), ("put", self.detail(active), self.payload()), ("patch", self.detail(active), {"brand_name": "Other"}), ("delete", self.detail(active), None), ("get", reverse("inventory:archived-items"), None), ("post", self.restore(archived), {})):
            with self.subTest(method=method, url=url):
                response = getattr(self.client, method)(url, data, format="json")
                self.assertEqual(response.status_code, 403)
                self.assertEqual(response.json()["code"], "authentication_required")

    def test_expired_invalid_and_deactivated_sessions_cannot_access_inventory(self):
        Session.objects.filter(session_key=self.client.session.session_key).update(expire_date=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.client.get(reverse("inventory:items")).json()["code"], "authentication_required")
        self.client.cookies["sessionid"] = "invalid-session"
        self.assertEqual(self.client.get(reverse("inventory:categories")).json()["code"], "authentication_required")
        self.client.force_login(self.user)
        self.user.is_active = False
        self.user.save(update_fields=["is_active"])
        self.assertEqual(self.client.get(reverse("inventory:items")).json()["code"], "authentication_required")

    def test_all_unsafe_methods_require_csrf_and_preserve_session(self):
        active = self.item()
        archived = self.item(is_archived=True)
        self.client.credentials()
        for method, url, data in (("post", reverse("inventory:items"), self.payload()), ("put", self.detail(active), self.payload()), ("patch", self.detail(active), {"brand_name": "Changed"}), ("delete", self.detail(active), None), ("post", self.restore(archived), {})):
            with self.subTest(method=method):
                response = getattr(self.client, method)(url, data, format="json")
                self.assertEqual(response.status_code, 403)
                self.assertEqual(response.json()["code"], "csrf_failed")
        self.assertEqual(self.client.get(reverse("accounts:me")).status_code, 200)

    def test_rotated_csrf_login_and_nonstaff_full_crud_flow(self):
        self.client.logout()
        self.csrf()
        response = self.client.post(reverse("accounts:login"), {"username": self.user.username, "password": self.password}, format="json")
        self.assertEqual(response.status_code, 200)
        self.csrf()
        created = self.create()
        self.assertEqual(created.status_code, 201)
        item = PharmaceuticalItem.objects.get(pk=created.json()["id"])
        self.assertEqual(self.client.put(self.detail(item), self.payload(), format="json").status_code, 200)
        self.assertEqual(self.client.patch(self.detail(item), {"brand_name": "Changed"}, format="json").status_code, 200)
        self.assertEqual(self.client.delete(self.detail(item)).status_code, 204)
        self.assertEqual(self.client.post(self.restore(item), {}, format="json").status_code, 200)
        self.assertEqual(self.client.post(reverse("accounts:logout")).status_code, 200)
        self.assertEqual(self.client.get(reverse("inventory:items")).json()["code"], "authentication_required")

    def test_inventory_success_and_error_responses_are_private_no_store(self):
        item = self.item()
        responses = [self.client.get(reverse("inventory:categories")), self.client.get(reverse("inventory:items")), self.client.get(self.detail(item)), self.create(), self.client.get(reverse("inventory:item-detail", args=[999999])), self.client.get(reverse("inventory:items"), {"category": "invalid"})]
        self.client.credentials()
        responses.append(self.create())
        self.client.logout()
        responses.append(self.client.get(reverse("inventory:items")))
        for response in responses:
            with self.subTest(status=response.status_code):
                self.assertIn("private", response["Cache-Control"])
                self.assertIn("no-store", response["Cache-Control"])

    def test_malformed_json_and_unsupported_actions_return_json_errors(self):
        response = self.client.post(reverse("inventory:items"), "{bad", content_type="application/json")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["code"], "parse_error")
        for method, url in (("post", self.detail(self.item())), ("post", reverse("inventory:archived-items")), ("delete", self.restore(self.item(is_archived=True)))):
            with self.subTest(method=method):
                response = getattr(self.client, method)(url, {}, format="json")
                self.assertEqual(response.status_code, 405)

    def test_integrity_failure_is_sanitized_and_rolls_back_created_record(self):
        save = PharmaceuticalItem.save
        def fail_after_save(instance, *args, **kwargs):
            save(instance, *args, **kwargs)
            raise IntegrityError("sensitive database details")
        with patch.object(PharmaceuticalItem, "save", autospec=True, side_effect=fail_after_save):
            response = self.create()
        self.field_error(response, "non_field_errors")
        self.assertNotIn("sensitive database", response.content.decode())
        self.assertEqual(PharmaceuticalItem.objects.count(), 0)

    def test_integrity_failure_does_not_partially_update_record(self):
        item = self.item()
        save = PharmaceuticalItem.save
        def fail_after_save(instance, *args, **kwargs):
            save(instance, *args, **kwargs)
            raise IntegrityError("private constraint details")
        with patch.object(PharmaceuticalItem, "save", autospec=True, side_effect=fail_after_save):
            response = self.client.patch(self.detail(item), {"brand_name": "Not persisted"}, format="json")
        self.field_error(response, "non_field_errors")
        item.refresh_from_db()
        self.assertEqual(item.brand_name, "Bexitil 500")

    def test_save_boundary_translates_model_validation_error(self):
        with patch.object(PharmaceuticalItem, "full_clean", side_effect=[None, DjangoValidationError({"expiry_date": ["Rejected at save boundary."]})]):
            response = self.create()
        self.field_error(response, "expiry_date")
        self.assertEqual(PharmaceuticalItem.objects.count(), 0)

    def test_list_category_serialization_has_constant_query_count(self):
        self.client.force_authenticate(user=self.user)
        self.item()
        with self.assertNumQueries(2):
            self.client.get(reverse("inventory:items"))
        for index in range(10):
            self.item(category=self.syrup.pk, brand_name=f"Other {index}")
        with self.assertNumQueries(2):
            response = self.client.get(reverse("inventory:items"))
            self.assertEqual(len(response.json()["results"]), 11)
