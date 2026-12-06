from django.urls import path

from .views import ArchivedItemListView, CategoryListView, ItemDetailView, ItemListCreateView, RestoreItemView
from .views import ExpiredItemListView, ExpiringSoonItemListView, ExpirySummaryView


app_name = "inventory"
urlpatterns = [
    path("categories/", CategoryListView.as_view(), name="categories"),
    path("items/", ItemListCreateView.as_view(), name="items"),
    path("items/archived/", ArchivedItemListView.as_view(), name="archived-items"),
    path("items/expiring-soon/", ExpiringSoonItemListView.as_view(), name="expiring-soon-items"),
    path("items/expired/", ExpiredItemListView.as_view(), name="expired-items"),
    path("items/expiry-summary/", ExpirySummaryView.as_view(), name="expiry-summary"),
    path("items/<int:pk>/restore/", RestoreItemView.as_view(), name="restore-item"),
    path("items/<int:pk>/", ItemDetailView.as_view(), name="item-detail"),
]
