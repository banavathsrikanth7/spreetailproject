from __future__ import annotations

from django.core.cache import cache
from django.db.models import Count, Sum
from django.db.models.functions import TruncMonth, TruncWeek
from django.urls import path
from rest_framework.response import Response
from rest_framework.views import APIView

from common.cache import user_analytics_key
from apps.expenses.models import Expense


class DashboardAnalyticsView(APIView):
    """PostgreSQL aggregation endpoint cached in Redis."""

    def get(self, request):
        currency = str(request.query_params.get("currency", request.user.default_currency)).upper()
        key = user_analytics_key(str(request.user.id), currency)
        cached = cache.get(key)
        if cached is not None:
            return Response(cached)

        qs = Expense.objects.filter(
            group__memberships__user=request.user, currency=currency
        ).distinct()

        totals = qs.aggregate(total_amount=Sum("amount"), expense_count=Count("id"))
        by_category = list(
            qs.values("category")
            .annotate(total=Sum("amount"), count=Count("id"))
            .order_by("-total")
        )
        by_month = list(
            qs.annotate(month=TruncMonth("expense_date"))
            .values("month")
            .annotate(total=Sum("amount"))
            .order_by("month")
        )
        by_week = list(
            qs.annotate(week=TruncWeek("expense_date"))
            .values("week")
            .annotate(total=Sum("amount"))
            .order_by("week")
        )
        by_group = list(
            qs.values("group__name")
            .annotate(total=Sum("amount"), count=Count("id"))
            .order_by("-total")
        )

        payload = {
            "currency": currency,
            "total_amount": str(totals["total_amount"] or 0),
            "expense_count": totals["expense_count"] or 0,
            "by_category": [{**r, "total": str(r["total"])} for r in by_category],
            "by_month": [{"month": r["month"].isoformat(), "total": str(r["total"])} for r in by_month if r["month"]],
            "by_week": [{"week": r["week"].isoformat(), "total": str(r["total"])} for r in by_week if r["week"]],
            "by_group": [{"group": r["group__name"], "total": str(r["total"]), "count": r["count"]} for r in by_group],
        }
        cache.set(key, payload, timeout=180)
        return Response(payload)


urlpatterns = [
    path("dashboard/", DashboardAnalyticsView.as_view(), name="analytics-dashboard"),
]
