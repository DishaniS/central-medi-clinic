from django.urls import path

from .views import CurrentUserView, csrf_token, login_view, logout_view


app_name = "accounts"
urlpatterns = [
    path("csrf/", csrf_token, name="csrf"),
    path("login/", login_view, name="login"),
    path("me/", CurrentUserView.as_view(), name="me"),
    path("logout/", logout_view, name="logout"),
]
