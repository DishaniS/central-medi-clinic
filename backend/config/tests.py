from django.test import SimpleTestCase, override_settings
from django.urls import path, reverse
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework.test import APIClient


@api_view(["GET"])
def protected_probe(request):
    return Response({"private": True})


urlpatterns = [path("protected-probe/", protected_probe)]


class HealthTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_anonymous_health_returns_expected_json(self):
        response = self.client.get(reverse("health"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(), {"status": "ok", "service": "Central Medi Clinic API"}
        )

    def test_health_rejects_post(self):
        self.assertEqual(self.client.post(reverse("health")).status_code, 405)

    def test_local_frontend_origins_are_allowed(self):
        for origin in ("http://localhost:5173", "http://127.0.0.1:5173"):
            with self.subTest(origin=origin):
                response = self.client.get(reverse("health"), HTTP_ORIGIN=origin)
                self.assertEqual(response["Access-Control-Allow-Origin"], origin)

    def test_untrusted_origin_has_no_cors_permission(self):
        response = self.client.get(
            reverse("health"), HTTP_ORIGIN="https://untrusted.example"
        )
        self.assertNotIn("Access-Control-Allow-Origin", response)

    @override_settings(ROOT_URLCONF=__name__)
    def test_default_api_permissions_require_authentication(self):
        self.assertEqual(self.client.get("/protected-probe/").status_code, 403)
