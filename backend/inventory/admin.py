from django.contrib import admin
from django import forms
from django.core import signing
from django.template.response import TemplateResponse
from django.http import HttpResponse
from .concurrency import record_version, StaleRecord
from django.db import transaction

from .models import Category, PharmaceuticalItem
from .validation import validate_and_save


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ["name", "display_order", "is_active"]
    search_fields = ["name"]
    list_filter = ["is_active"]
    ordering = ["display_order", "name"]


class PharmaceuticalAdminForm(forms.ModelForm):
    expected_version = forms.CharField(widget=forms.HiddenInput, required=False)

    class Meta:
        model = PharmaceuticalItem
        fields = '__all__'

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance.pk:
            self.initial['expected_version'] = record_version(self.instance)

    def clean(self):
        values = super().clean()
        if self.instance.pk and values.get('expected_version') != record_version(self.instance):
            raise forms.ValidationError('This item changed. Review the latest record; your submitted values have been retained.')
        return values


@admin.register(PharmaceuticalItem)
class PharmaceuticalItemAdmin(admin.ModelAdmin):
    form = PharmaceuticalAdminForm

    def changeform_view(self, request, object_id=None, form_url='', extra_context=None):
        try:
            return super().changeform_view(request, object_id, form_url, extra_context)
        except StaleRecord:
            # The enclosing admin transaction has rolled back. Never retry a write.
            return HttpResponse('The record changed while saving. No changes were saved. Go Back to retain/copy your input, then review the latest record.', status=409, content_type='text/plain')

    list_display = [
        "brand_name", "generic_name", "category", "manufacturing_date",
        "expiry_date", "remaining_expiry_units", "is_archived",
    ]
    search_fields = ["brand_name", "generic_name"]
    list_filter = ["category", "expiry_date", "is_archived"]
    ordering = ["expiry_date", "brand_name", "id"]
    date_hierarchy = "expiry_date"
    readonly_fields = ["created_at", "updated_at"]
    list_select_related = ["category"]
    actions = ["archive_items", "restore_items"]

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.action(description="Archive selected pharmaceutical items", permissions=["change"])
    def archive_items(self, request, queryset):
        return self._set_archived(request, queryset, True)

    @admin.action(description="Restore selected pharmaceutical items", permissions=["change"])
    def restore_items(self, request, queryset):
        return self._set_archived(request, queryset, False)

    def _set_archived(self, request, queryset, archived):
        action = 'archive_items' if archived else 'restore_items'
        if not request.POST.get('_confirm_versioned_action'):
            records = list(queryset.select_related('category'))
            versions = signing.dumps({str(item.pk): record_version(item) for item in records}, salt='admin-inventory-lifecycle')
            return TemplateResponse(request, 'admin/inventory/confirm_lifecycle.html', {
                **self.admin_site.each_context(request), 'title': 'Review inventory changes',
                'records': records, 'versions': versions, 'action': action,
                'operation': 'Archive' if archived else 'Restore', 'opts': self.model._meta,
                'select_across': request.POST.get('select_across') == '1',
            })
        try:
            expected = signing.loads(request.POST.get('expected_versions', ''), salt='admin-inventory-lifecycle', max_age=900)
        except signing.BadSignature:
            return HttpResponse('This confirmation is invalid or expired. Review the current records again.', status=409, content_type='text/plain')
        count = 0
        try:
            with transaction.atomic(using=queryset.db):
                records = list(queryset)
                if set(expected) != {str(item.pk) for item in records}:
                    raise StaleRecord()
                for item in records:
                    if expected[str(item.pk)] != record_version(item):
                        raise StaleRecord()
                    item.is_archived = archived
                    validate_and_save(item, using=queryset.db, update_fields=['is_archived', 'updated_at'])
                    self.log_change(request, item, 'Archived' if archived else 'Restored')
                    count += 1
        except StaleRecord:
            return HttpResponse('A selected record changed. No selected records were changed. Review and confirm the current records again.', status=409, content_type='text/plain')
        self.message_user(request, f"{count} pharmaceutical item(s) {'archived' if archived else 'restored'}.")
