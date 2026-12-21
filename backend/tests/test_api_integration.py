"""Pytest-Django API integration tests covering auth, groups, expenses, settlements, and security."""
from decimal import Decimal
import pytest
from rest_framework.test import APIClient
from apps.accounts.models import User


@pytest.mark.django_db
class TestSpreetailAPIIntegration:
    def setup_method(self):
        self.client = APIClient()
        self.user_a = User.objects.create_user(
            email="alice@example.com", full_name="Alice", password="StrongPassword!123"
        )
        self.user_b = User.objects.create_user(
            email="bob@example.com", full_name="Bob", password="StrongPassword!123"
        )

    def test_jwt_login_refresh_and_logout_blacklist(self):
        login = self.client.post(
            "/api/v1/auth/login/",
            {"email": "alice@example.com", "password": "StrongPassword!123"},
            format="json",
        )
        assert login.status_code == 200
        access = login.data["access"]
        refresh = login.data["refresh"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        profile = self.client.get("/api/v1/auth/profile/")
        assert profile.status_code == 200
        assert profile.data["email"] == "alice@example.com"

        logout = self.client.post("/api/v1/auth/logout/", {"refresh": refresh}, format="json")
        assert logout.status_code == 200

        # Refresh token must now be blacklisted
        reused = self.client.post("/api/v1/auth/refresh/", {"refresh": refresh}, format="json")
        assert reused.status_code == 401

    def test_unauthorized_group_access_blocked(self):
        self.client.force_authenticate(user=self.user_a)
        created = self.client.post(
            "/api/v1/groups/",
            {"name": "Private Trip", "group_type": "Trip", "currency": "INR"},
            format="json",
        )
        assert created.status_code == 201
        group_id = created.data["id"]

        self.client.force_authenticate(user=self.user_b)
        forbidden = self.client.get(f"/api/v1/groups/{group_id}/")
        assert forbidden.status_code in (403, 404)

    def test_idempotent_settlement_creation_and_terminal_lock(self):
        self.client.force_authenticate(user=self.user_a)
        group = self.client.post(
            "/api/v1/groups/",
            {"name": "Roommates", "group_type": "Home", "currency": "INR"},
            format="json",
        ).data
        self.client.force_authenticate(user=self.user_b)
        self.client.post(
            "/api/v1/groups/join/", {"invite_code": group["invite_code"]}, format="json"
        )

        payload = {
            "group": group["id"],
            "from_user": str(self.user_b.id),
            "to_user": str(self.user_a.id),
            "amount": "500.00",
            "currency": "INR",
        }
        headers = {"HTTP_IDEMPOTENCY_KEY": "idem-test-0001"}
        r1 = self.client.post("/api/v1/settlements/", payload, format="json", **headers)
        r2 = self.client.post("/api/v1/settlements/", payload, format="json", **headers)
        assert r1.status_code == 201
        assert r2.status_code == 200
        assert r1.data["id"] == r2.data["id"]

        confirm1 = self.client.post(f"/api/v1/settlements/{r1.data['id']}/confirm/")
        assert confirm1.status_code == 200
        assert confirm1.data["status"] == "confirmed"
        confirm2 = self.client.post(f"/api/v1/settlements/{r1.data['id']}/cancel/")
        assert confirm2.status_code == 409
