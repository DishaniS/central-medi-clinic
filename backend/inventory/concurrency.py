"""Strong version preconditions backed by atomic updated_at compare-and-swap."""
import hashlib
import re
from rest_framework.exceptions import APIException

class StaleRecord(Exception):
    pass

class PreconditionRequired(APIException):
    status_code = 428
    default_detail = 'Reload the record and supply its version using If-Match.'
    default_code = 'precondition_required'

class InvalidPrecondition(APIException):
    status_code = 400
    default_detail = 'Supply exactly one strong record version in If-Match.'
    default_code = 'invalid_precondition'

class RecordConflict(APIException):
    status_code = 412
    default_detail = 'This item changed. Review the latest information before trying again.'
    default_code = 'record_conflict'

class WriteBusy(APIException):
    status_code = 409
    default_detail = 'Another write is in progress. Review the latest record and try again manually.'
    default_code = 'write_busy'

def record_version(item):
    raw = f'{item.pk}:{item.updated_at.isoformat(timespec="microseconds")}'
    return '"' + hashlib.sha256(raw.encode()).hexdigest() + '"'

def require_version(request, item):
    supplied = request.headers.get('If-Match')
    if supplied is None:
        raise PreconditionRequired()
    if not re.fullmatch(r'"[0-9a-f]{64}"', supplied):
        raise InvalidPrecondition()
    if supplied != record_version(item):
        raise RecordConflict()
