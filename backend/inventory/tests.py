from datetime import date, datetime, timedelta, timezone as datetime_timezone
from importlib import import_module
from types import SimpleNamespace
from unittest.mock import patch

from django.core import signing
from django.contrib import admin
from django.contrib.admin.models import LogEntry
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.db.models.deletion import ProtectedError
from django.test import RequestFactory, TestCase
from django.urls import reverse
from django.utils import timezone

from .admin import CategoryAdmin, PharmaceuticalItemAdmin
from .models import Category, PharmaceuticalItem
from .validation import validate_and_save
from .concurrency import record_version


TODAY = date(2026, 12, 1)
SEED_NAMES = ["Syrup", "Tablets", "IV", "Milk Powders", "Sachets", "Cream", "Lotions", "Shampoo"]


class InventoryTestCase(TestCase):
    def setUp(self):
        self.reference_date = patch("inventory.models.timezone.localdate", return_value=TODAY)
        self.reference_date.start()
        self.addCleanup(self.reference_date.stop)
        self.category = Category.objects.get(name="Tablets")

    def item(self, **overrides):
        # Confirmed user sample, confined to the isolated test database.
        values = {
            "category": self.category,
            "brand_name": "Bexitil 500",
            "generic_name": "Cefuroxime 500 mg",
            "manufacturing_date": date(2026, 1, 15),
            "expiry_date": date(2027, 1, 1),
            "remaining_expiry_units": "10 boxes or 300 tablets",
        }
        values.update(overrides)
        return PharmaceuticalItem(**values)

    def assert_field_error(self, instance, field):
        with self.assertRaises(ValidationError) as caught:
            instance.full_clean()
        self.assertIn(field, caught.exception.message_dict)


class CategoryTests(InventoryTestCase):
    def test_valid_creation_defaults_and_string(self):
        category = validate_and_save(Category(name="  Test category  "))
        category.refresh_from_db()
        self.assertEqual(category.name, "Test category")
        self.assertEqual(str(category), "Test category")
        self.assertEqual(category.display_order, 0)
        self.assertTrue(category.is_active)

    def test_name_is_required_and_not_whitespace(self):
        for value in (None, "", " \t\n "):
            with self.subTest(value=value):
                self.assert_field_error(Category(name=value), "name")

    def test_name_max_length_and_trim_before_length_validation(self):
        self.assert_field_error(Category(name="x" * 101), "name")
        category = Category(name="  " + "x" * 100 + "  ")
        category.full_clean()
        self.assertEqual(len(category.name), 100)

    def test_duplicates_include_case_and_surrounding_whitespace(self):
        for name in ("Tablets", "tablets", " TABLETS "):
            with self.subTest(name=name), self.assertRaises(ValidationError):
                validate_and_save(Category(name=name))

    def test_case_insensitive_uniqueness_is_enforced_by_database(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Category.objects.create(name="TABLETS")

    def test_editing_same_category_preserves_uniqueness(self):
        self.category.name = " Tablets "
        validate_and_save(self.category)
        self.assertEqual(self.category.name, "Tablets")

    def test_default_ordering_uses_display_order_then_name(self):
        first = validate_and_save(Category(name="Alpha test", display_order=0))
        second = validate_and_save(Category(name="Beta test", display_order=0))
        self.assertEqual(list(Category.objects.all()[:2]), [first, second])
        self.assertEqual(list(Category.objects.filter(display_order__gt=0).values_list("name", flat=True)), SEED_NAMES)

    def test_display_order_must_be_nonnegative(self):
        self.assert_field_error(Category(name="Invalid order", display_order=-1), "display_order")


class CategorySeedTests(InventoryTestCase):
    def test_migrations_seed_exact_categories_in_order_and_active(self):
        self.assertEqual(list(Category.objects.values_list("name", "display_order", "is_active")), [
            (name, order, True) for order, name in enumerate(SEED_NAMES, 1)
        ])

    def test_seed_is_repeat_safe_with_historical_models(self):
        migration = import_module("inventory.migrations.0002_seed_categories")
        historical = MigrationExecutor(connection).loader.project_state([("inventory", "0001_initial")]).apps
        original_ids = list(Category.objects.values_list("pk", flat=True))
        editor = SimpleNamespace(connection=connection)
        migration.seed_categories(historical, editor)
        migration.seed_categories(historical, editor)
        self.assertEqual(Category.objects.count(), 8)
        self.assertEqual(list(Category.objects.values_list("pk", flat=True)), original_ids)

    def test_data_migration_reverse_keeps_referenced_categories(self):
        item = validate_and_save(self.item())
        migration = import_module("inventory.migrations.0002_seed_categories").Migration
        operation = migration.operations[0]
        operation.reverse_code(None, None)
        self.assertEqual(Category.objects.count(), 8)
        self.assertTrue(PharmaceuticalItem.objects.filter(pk=item.pk).exists())


class PharmaceuticalItemTests(InventoryTestCase):
    def test_valid_confirmed_sample_and_string(self):
        item = validate_and_save(self.item())
        item.refresh_from_db()
        self.assertEqual(item.category, self.category)
        self.assertEqual(item.remaining_expiry_units, "10 boxes or 300 tablets")
        self.assertEqual(str(item), "Bexitil 500 (expires 2027-01-01)")
        self.assertFalse(item.is_archived)

    def test_all_input_fields_are_required(self):
        for field in ("category", "brand_name", "generic_name", "manufacturing_date", "expiry_date", "remaining_expiry_units"):
            with self.subTest(field=field):
                self.assert_field_error(self.item(**{field: None}), field)

    def test_text_fields_reject_blank_and_whitespace(self):
        for field in ("brand_name", "generic_name", "remaining_expiry_units"):
            for value in ("", " \t\n "):
                with self.subTest(field=field, value=value):
                    self.assert_field_error(self.item(**{field: value}), field)

    def test_text_is_normalized_and_limits_are_enforced(self):
        item = validate_and_save(self.item(brand_name=" Bexitil 500 ", generic_name=" Cefuroxime 500 mg\t", remaining_expiry_units=" 20 bottles\n"))
        item.refresh_from_db()
        self.assertEqual((item.brand_name, item.generic_name, item.remaining_expiry_units), ("Bexitil 500", "Cefuroxime 500 mg", "20 bottles"))
        for field in ("brand_name", "generic_name", "remaining_expiry_units"):
            with self.subTest(field=field):
                self.assert_field_error(self.item(**{field: "x" * 256}), field)

    def test_flexible_units_are_accepted(self):
        for units in ("10 boxes", "300 tablets", "10 boxes or 300 tablets", "20 bottles", "15 tubes"):
            with self.subTest(units=units):
                self.assertEqual(validate_and_save(self.item(remaining_expiry_units=units)).remaining_expiry_units, units)

    def test_future_manufacturing_date_is_rejected(self):
        self.assert_field_error(self.item(manufacturing_date=TODAY + timedelta(days=1)), "manufacturing_date")

    def test_manufacturing_today_is_accepted(self):
        validate_and_save(self.item(manufacturing_date=TODAY))

    def test_manufacturing_validation_uses_colombo_calendar_date(self):
        self.reference_date.stop()
        # UTC is still November 30; Colombo has already reached December 1.
        instant = datetime(2026, 11, 30, 20, 0, tzinfo=datetime_timezone.utc)
        with timezone.override("Asia/Colombo"), patch("django.utils.timezone.now", return_value=instant):
            validate_and_save(self.item(manufacturing_date=TODAY))
            self.assert_field_error(self.item(manufacturing_date=TODAY + timedelta(days=1)), "manufacturing_date")

    def test_expiry_must_be_strictly_later_than_manufacture(self):
        for expires in (date(2026, 1, 14), date(2026, 1, 15)):
            with self.subTest(expires=expires):
                self.assert_field_error(self.item(expiry_date=expires), "expiry_date")

    def test_expired_items_are_accepted(self):
        item = validate_and_save(self.item(expiry_date=date(2026, 2, 1)))
        self.assertLess(item.expiry_date, TODAY)

    def test_invalid_dates_raise_field_errors_without_type_errors(self):
        for field in ("manufacturing_date", "expiry_date"):
            for value in ("invalid", "2026-99-99", "", 42, [], {}):
                with self.subTest(field=field, value=value):
                    self.assert_field_error(self.item(**{field: value}), field)

    def test_iso_date_strings_are_normalized(self):
        item = validate_and_save(self.item(manufacturing_date="2026-01-15", expiry_date="2027-01-01"))
        self.assertEqual(item.manufacturing_date, date(2026, 1, 15))
        self.assertEqual(item.expiry_date, date(2027, 1, 1))

    def test_invalid_or_missing_foreign_key_raises_validation_error(self):
        for category_id in (999999, "invalid"):
            item = self.item()
            item.category_id = category_id
            with self.subTest(category_id=category_id):
                self.assert_field_error(item, "category")

    def test_same_names_with_different_dates_and_units_are_allowed(self):
        first = validate_and_save(self.item())
        second = validate_and_save(self.item(expiry_date=date(2027, 2, 1), remaining_expiry_units="20 tablets"))
        self.assertNotEqual(first.pk, second.pk)
        self.assertEqual(first.brand_name, second.brand_name)
        self.assertEqual(first.generic_name, second.generic_name)

    def test_default_ordering_uses_expiry_brand_and_id(self):
        later = validate_and_save(self.item(expiry_date=date(2027, 2, 1)))
        zulu = validate_and_save(self.item(brand_name="Zulu"))
        alpha1 = validate_and_save(self.item(brand_name="Alpha"))
        alpha2 = validate_and_save(self.item(brand_name="Alpha"))
        self.assertEqual(list(PharmaceuticalItem.objects.all()), [alpha1, alpha2, zulu, later])

    def test_database_date_constraint_blocks_unvalidated_writes(self):
        for expires in (date(2026, 1, 14), date(2026, 1, 15)):
            with self.subTest(expires=expires), self.assertRaises(IntegrityError), transaction.atomic():
                self.item(expiry_date=expires).save()

    def test_database_date_constraint_blocks_bulk_update(self):
        item = validate_and_save(self.item())
        with self.assertRaises(IntegrityError), transaction.atomic():
            PharmaceuticalItem.objects.filter(pk=item.pk).update(expiry_date=item.manufacturing_date)

    def test_referenced_category_cannot_be_deleted(self):
        validate_and_save(self.item())
        with self.assertRaises(ProtectedError):
            self.category.delete()

    def test_inactive_category_is_rejected_for_new_item(self):
        self.category.is_active = False
        validate_and_save(self.category)
        self.assert_field_error(self.item(), "category")

    def test_assigning_different_inactive_category_is_rejected(self):
        item = validate_and_save(self.item())
        inactive = validate_and_save(Category(name="Inactive test", is_active=False))
        item.category = inactive
        self.assert_field_error(item, "category")

    def test_existing_inactive_category_remains_readable_and_editable(self):
        item = validate_and_save(self.item())
        self.category.is_active = False
        validate_and_save(self.category)
        item = PharmaceuticalItem.objects.only("id", "brand_name").get(pk=item.pk)
        item.brand_name = "Updated name"
        validate_and_save(item)
        item.refresh_from_db()
        self.assertEqual(item.brand_name, "Updated name")
        self.assertEqual(item.category_id, self.category.pk)

    def test_existing_item_can_move_to_an_active_category(self):
        item = validate_and_save(self.item())
        item.category = Category.objects.get(name="Cream")
        validate_and_save(item)
        item.refresh_from_db()
        self.assertEqual(item.category.name, "Cream")

    def test_archive_and_restore_preserve_record(self):
        item = validate_and_save(self.item())
        item.is_archived = True
        validate_and_save(item)
        self.assertEqual(PharmaceuticalItem.objects.filter(is_archived=True).count(), 1)
        item.is_archived = False
        validate_and_save(item)
        self.assertTrue(PharmaceuticalItem.objects.filter(pk=item.pk, is_archived=False).exists())

    def test_timestamps_are_automatic(self):
        first_time = datetime(2026, 12, 1, 0, 0, tzinfo=datetime_timezone.utc)
        next_time = first_time + timedelta(hours=1)
        with patch("django.utils.timezone.now", return_value=first_time):
            item = validate_and_save(self.item())
        with patch("django.utils.timezone.now", return_value=next_time):
            item.remaining_expiry_units = "5 boxes"
            validate_and_save(item)
        item.refresh_from_db()
        self.assertEqual(item.created_at, first_time)
        self.assertEqual(item.updated_at, next_time)

    def test_validated_partial_save_preserves_unrelated_fields(self):
        item = validate_and_save(self.item())
        item.remaining_expiry_units = " 5 boxes "
        validate_and_save(item, update_fields=["remaining_expiry_units", "updated_at"])
        item.refresh_from_db()
        self.assertEqual(item.remaining_expiry_units, "5 boxes")
        self.assertEqual(item.brand_name, "Bexitil 500")

    def test_validation_helper_does_not_persist_invalid_data(self):
        with self.assertRaises(ValidationError):
            validate_and_save(self.item(brand_name=" "))
        self.assertEqual(PharmaceuticalItem.objects.count(), 0)

    def test_expected_constraints_and_nonredundant_indexes_exist(self):
        with connection.cursor() as cursor:
            item_constraints = connection.introspection.get_constraints(cursor, PharmaceuticalItem._meta.db_table)
            category_constraints = connection.introspection.get_constraints(cursor, Category._meta.db_table)
        self.assertTrue(item_constraints["inventory_item_expiry_after_mfg"]["check"])
        self.assertTrue(category_constraints["inventory_category_name_ci_uniq"]["unique"])
        self.assertEqual(item_constraints["inventory_item_expiry_idx"]["columns"], ["expiry_date", "brand_name", "id"])
        self.assertEqual(item_constraints["inventory_item_archive_idx"]["columns"], ["is_archived", "expiry_date"])
        category_indexes = [entry for entry in item_constraints.values() if entry["index"] and entry["columns"] == ["category_id"]]
        self.assertEqual(len(category_indexes), 1)


class InventoryAdminTests(InventoryTestCase):
    def setUp(self):
        super().setUp()
        # Test-only identity with an unusable password. No development user is created.
        self.user = get_user_model().objects.create_superuser(username="test-admin", password=None)
        self.client.force_login(self.user)
        self.request = RequestFactory().get("/admin/")
        self.request.user = self.user
        self.model_admin = admin.site._registry[PharmaceuticalItem]

    def form_data(self, **overrides):
        data = {
            "category": self.category.pk, "brand_name": "Bexitil 500",
            "generic_name": "Cefuroxime 500 mg", "manufacturing_date": "2026-01-15",
            "expiry_date": "2027-01-01", "remaining_expiry_units": "10 boxes or 300 tablets",
        }
        data.update(overrides)
        return data

    def test_models_are_registered_and_admin_routes_require_login(self):
        self.assertIsInstance(admin.site._registry[Category], CategoryAdmin)
        self.assertIsInstance(self.model_admin, PharmaceuticalItemAdmin)
        self.client.logout()
        self.assertEqual(self.client.get(reverse("admin:inventory_pharmaceuticalitem_changelist")).status_code, 302)

    def test_admin_lists_are_accessible_and_timestamps_readonly(self):
        for model in ("category", "pharmaceuticalitem"):
            self.assertEqual(self.client.get(reverse(f"admin:inventory_{model}_changelist")).status_code, 200)
        self.assertEqual(self.model_admin.readonly_fields, ["created_at", "updated_at"])

    def test_admin_form_enforces_dates_required_text_and_inactive_assignment(self):
        form_class = self.model_admin.get_form(self.request)
        for overrides, field in (({"manufacturing_date": "2026-12-02"}, "manufacturing_date"), ({"expiry_date": "2026-01-15"}, "expiry_date"), ({"brand_name": " "}, "brand_name")):
            with self.subTest(overrides=overrides):
                form = form_class(data=self.form_data(**overrides))
                self.assertFalse(form.is_valid())
                self.assertIn(field, form.errors)
        self.category.is_active = False
        validate_and_save(self.category)
        form = form_class(data=self.form_data())
        self.assertFalse(form.is_valid())
        self.assertIn("category", form.errors)

    def test_admin_can_edit_item_with_existing_inactive_category(self):
        item = validate_and_save(self.item())
        self.category.is_active = False
        validate_and_save(self.category)
        form = self.model_admin.get_form(self.request, obj=item)(data=self.form_data(expected_version=record_version(item), remaining_expiry_units="5 boxes"), instance=item)
        self.assertTrue(form.is_valid(), form.errors)
        form.save()
        item.refresh_from_db()
        self.assertEqual(item.remaining_expiry_units, "5 boxes")

    def test_category_admin_form_checks_case_insensitive_uniqueness(self):
        category_admin = admin.site._registry[Category]
        form = category_admin.get_form(self.request)(data={"name": " tablets ", "display_order": 9, "is_active": True})
        self.assertFalse(form.is_valid())

    def test_permanent_item_deletion_is_disabled(self):
        item = validate_and_save(self.item())
        self.assertFalse(self.model_admin.has_delete_permission(self.request, item))
        self.assertNotIn("delete_selected", self.model_admin.get_actions(self.request))
        response = self.client.post(reverse("admin:inventory_pharmaceuticalitem_delete", args=[item.pk]), {"post": "yes"})
        self.assertEqual(response.status_code, 403)
        self.assertTrue(PharmaceuticalItem.objects.filter(pk=item.pk).exists())

    def test_category_admin_cannot_delete_referenced_category(self):
        validate_and_save(self.item())
        response = self.client.post(reverse("admin:inventory_category_delete", args=[self.category.pk]), {"post": "yes"})
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Cannot delete category")
        self.assertTrue(Category.objects.filter(pk=self.category.pk).exists())

    def test_archive_restore_actions_preserve_records_and_audit_changes(self):
        item = validate_and_save(self.item())
        queryset = PharmaceuticalItem.objects.filter(pk=item.pk)
        with patch.object(self.model_admin, "message_user"):
            self.request.POST = {'_confirm_versioned_action':'1','expected_versions':signing.dumps({str(item.pk):record_version(item)},salt='admin-inventory-lifecycle')}
            self.model_admin.archive_items(self.request, queryset)
            item.refresh_from_db()
            self.assertTrue(item.is_archived)
            self.request.POST = {'_confirm_versioned_action':'1','expected_versions':signing.dumps({str(item.pk):record_version(item)},salt='admin-inventory-lifecycle')}
            self.model_admin.restore_items(self.request, queryset)
        item.refresh_from_db()
        self.assertFalse(item.is_archived)
        self.assertEqual(LogEntry.objects.filter(object_id=str(item.pk)).count(), 2)
