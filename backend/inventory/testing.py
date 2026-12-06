"""Legacy regression client adapted to the mandatory conditional-write contract.
New precondition and concurrent-write tests use the unmodified APIClient.
"""
import re
from rest_framework.test import APIClient
from .models import PharmaceuticalItem
from .concurrency import record_version

class ConditionalAPIClient(APIClient):
    def generic(self, method, path, data='', content_type='application/octet-stream', secure=False, **extra):
        match = re.fullmatch(r'/api/items/([0-9]+)/(?:restore/)?', str(path))
        if method in ('PUT', 'PATCH', 'DELETE', 'POST') and match and 'HTTP_IF_MATCH' not in extra:
            item = PharmaceuticalItem.objects.filter(pk=match.group(1)).first()
            if item is not None:
                extra['HTTP_IF_MATCH'] = record_version(item)
        return super().generic(method, path, data, content_type, secure, **extra)
