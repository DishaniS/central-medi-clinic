from django.db import transaction, OperationalError, connection
from django.db.models import Count, Q
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import generics, status
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from .errors import inventory_exception_handler
from .concurrency import require_version, record_version, StaleRecord, RecordConflict, WriteBusy
from .expiry import ExpiryStatus, WARNING_MONTHS, status_query, using_reference_date
from .filters import InventoryFilter
from .models import Category, PharmaceuticalItem
from .pagination import ItemPagination
from .serializers import CategorySerializer, PharmaceuticalItemSerializer, save_validated_item


@method_decorator(never_cache, name="dispatch")
class InventoryAPIView(generics.GenericAPIView):
    """Inherited session authentication/permissions; no changes to auth contracts."""

    def get_exception_handler(self):
        return inventory_exception_handler

    def dispatch(self, request, *args, **kwargs):
        self.reference_date = timezone.localdate()
        # Context also covers model full_clean() calls during validation/save.
        # Always reset it, including permission, validation and database errors.
        with using_reference_date(self.reference_date):
            return super().dispatch(request, *args, **kwargs)

    def handle_exception(self, exc):
        if isinstance(exc, StaleRecord):
            exc = RecordConflict()
        elif isinstance(exc, OperationalError) and ((connection.vendor == 'sqlite' and ('locked' in str(exc).lower() or 'busy' in str(exc).lower())) or getattr(exc.__cause__, 'sqlstate', None) in ('40001', '40P01', '55P03')):
            exc = WriteBusy()
        return super().handle_exception(exc)

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        if isinstance(response.data, dict) and response.data.get('record_version'):
            response['ETag'] = response.data['record_version']
        return response

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["reference_date"] = self.reference_date
        return context


class CategoryListView(InventoryAPIView, generics.ListAPIView):
    serializer_class = CategorySerializer
    pagination_class = None
    queryset = Category.objects.filter(is_active=True).order_by("display_order", "name")


class ItemQuerysetMixin:
    serializer_class = PharmaceuticalItemSerializer
    archived = False

    def get_queryset(self):
        queryset = PharmaceuticalItem.objects.select_related("category").filter(is_archived=self.archived)
        return queryset

    def get_object(self):
        try:
            unsafe = self.request.method in ('PUT', 'PATCH', 'DELETE', 'POST')
            queryset = PharmaceuticalItem.objects.select_related('category') if unsafe else self.get_queryset()
            item = queryset.get(pk=self.kwargs["pk"])
        except PharmaceuticalItem.DoesNotExist:
            raise NotFound("Pharmaceutical item not found.") from None
        self.check_object_permissions(self.request, item)
        if unsafe:
            require_version(self.request, item)
            if item.is_archived != self.archived:
                raise NotFound('Pharmaceutical item not found.')
        return item


class ItemListCreateView(ItemQuerysetMixin, InventoryAPIView, generics.ListCreateAPIView):
    pagination_class = ItemPagination
    filter_backends = [InventoryFilter]


class ArchivedItemListView(ItemQuerysetMixin, InventoryAPIView, generics.ListAPIView):
    archived = True
    pagination_class = ItemPagination
    filter_backends = [InventoryFilter]


class ExpiringSoonItemListView(ItemListCreateView):
    fixed_expiry_status = ExpiryStatus.EXPIRING_SOON
    http_method_names = ["get", "head", "options"]


class ExpiredItemListView(ItemListCreateView):
    fixed_expiry_status = ExpiryStatus.EXPIRED
    http_method_names = ["get", "head", "options"]


class ExpirySummaryView(InventoryAPIView):
    def get(self, request, *args, **kwargs):
        today = self.reference_date
        counts = PharmaceuticalItem.objects.filter(is_archived=False).aggregate(
            total_items=Count("pk"),
            normal_items=Count("pk", filter=status_query(ExpiryStatus.NORMAL, today)),
            expiring_soon_items=Count("pk", filter=status_query(ExpiryStatus.EXPIRING_SOON, today)),
            expired_items=Count("pk", filter=status_query(ExpiryStatus.EXPIRED, today)),
            expiring_today_items=Count("pk", filter=Q(expiry_date=today)),
        )
        return Response({"as_of_date": today.isoformat(), "warning_months": WARNING_MONTHS, **counts})


class ItemDetailView(ItemQuerysetMixin, InventoryAPIView, generics.RetrieveUpdateDestroyAPIView):
    @transaction.atomic
    def update(self, request, *args, **kwargs):
        return super().update(request, *args, **kwargs)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        item = self.get_object()
        item.is_archived = True
        save_validated_item(item, update_fields=["is_archived", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class RestoreItemView(ItemQuerysetMixin, InventoryAPIView):
    archived = True

    @transaction.atomic
    def post(self, request, *args, **kwargs):
        if request.data not in ({}, None):
            raise ValidationError({"non_field_errors": ["Restore does not accept item fields."]})
        item = self.get_object()
        item.is_archived = False
        save_validated_item(item, update_fields=["is_archived", "updated_at"])
        return Response(self.get_serializer(item).data)
