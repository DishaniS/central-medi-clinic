import re
from urllib.parse import urlsplit

from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.pagination import PageNumberPagination


class ItemPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100
    last_page_strings = ()

    def get_page_size(self, request):
        if self.page_size_query_param not in request.query_params:
            return self.page_size
        value = request.query_params[self.page_size_query_param].strip()
        if not re.fullmatch(r"[0-9]+", value) or not value.strip("0"):
            raise ValidationError({"page_size": ["Enter a positive integer page size."]})
        number = value.lstrip("0")
        return self.max_page_size if len(number) > 3 else min(int(number), self.max_page_size)

    def get_page_number(self, request, paginator):
        value = request.query_params.get(self.page_query_param, "1").strip()
        if not re.fullmatch(r"[0-9]+", value) or not value.strip("0"):
            raise ValidationError({"page": ["Enter a positive integer page number."]})
        number = value.lstrip("0")
        if len(number) > 9:
            raise NotFound("Invalid page.")
        return int(number)

    @staticmethod
    def relative_link(link):
        if link is None:
            return None
        parts = urlsplit(link)
        return parts.path + ("?" + parts.query if parts.query else "")

    def get_next_link(self):
        return self.relative_link(super().get_next_link())

    def get_previous_link(self):
        return self.relative_link(super().get_previous_link())
