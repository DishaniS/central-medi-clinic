import json
import logging
from functools import wraps
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.csrf import csrf_failure as django_csrf_failure
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import LoginSerializer
from .throttles import login_limiter, RateLimitUnavailable


def error(detail, code, status=400, **extra):
    return JsonResponse({"detail": detail, "code": code, **extra}, status=status)


def method_error(allowed):
    response = error("Method not allowed.", "method_not_allowed", 405)
    response["Allow"] = allowed
    return response


@never_cache
def csrf_failure(request, reason=""):
    if request.path.startswith("/api/"):
        return error("CSRF validation failed. Refresh your security token and try again.", "csrf_failed", 403)
    return django_csrf_failure(request, reason=reason)


@never_cache
def csrf_token(request):
    if request.method != "GET":
        return method_error("GET")
    return JsonResponse({"csrfToken": get_token(request)})


def login_cache_guard(view):
    @wraps(view)
    def guarded(request, *args, **kwargs):
        try:
            return view(request, *args, **kwargs)
        except RateLimitUnavailable:
            logging.getLogger('django.security').warning('Login rate-limit store unavailable; sign-in rejected.')
            return error('Sign-in is temporarily unavailable. Please try again later.', 'rate_limit_unavailable', 503)
    return guarded


@never_cache
@csrf_protect
@login_cache_guard
def login_view(request):
    if request.method != "POST":
        return method_error("POST")
    if request.content_type != "application/json":
        return error("Send a JSON request body.", "invalid_request")
    try:
        data = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        return error("Send a valid JSON request body.", "invalid_request")
    if not isinstance(data, dict):
        return error("Send a JSON object.", "invalid_request")
    raw_username = data.get("username", "")
    limiter = login_limiter(request, raw_username.strip() if isinstance(raw_username, str) else "")
    with limiter.lock:
        if limiter.blocked():
            response = error("Too many login attempts. Please try again later.", "rate_limited", 429)
            response["Retry-After"] = str(settings.LOGIN_FAILURE_WINDOW_SECONDS)
            return response
        serializer = LoginSerializer(data=data)
        if not serializer.is_valid():
            limiter.record_failure()
            return error("Check the username and password fields.", "validation_error", errors=serializer.errors)
        user = authenticate(request, **serializer.validated_data)
        if user is None or not user.is_active:
            limiter.record_failure()
            return error("Invalid username or password.", "invalid_credentials")
        limiter.reset_pair()
    # Do not authenticate the session until the shared limiter transaction commits.
    login(request, user)
    # An absolute datetime prevents later session writes sliding the deadline.
    request.session.set_expiry(timezone.now() + timedelta(seconds=settings.SESSION_COOKIE_AGE))
    return JsonResponse({"message": "Login successful.", "user": {"id": user.pk, "username": user.get_username()}})


@never_cache
@csrf_protect
def logout_view(request):
    if request.method != "POST":
        return method_error("POST")
    logout(request)
    return JsonResponse({"message": "Logout successful."})


@method_decorator(never_cache, name="dispatch")
class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({"id": request.user.pk, "username": request.user.get_username()})
