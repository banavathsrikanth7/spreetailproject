from __future__ import annotations

from decimal import Decimal
from django.core.cache import cache
from django.shortcuts import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from common.cache import group_balance_key
from apps.groups.models import Group, GroupMembership
from apps.expenses.models import Expense
from apps.settlements.models import Settlement
from .services.debt_simplifier import TransferEdge, simplify_debts


class GroupBalanceView(APIView):
    def get(self, request, group_id):
        group = get_object_or_404(Group, id=group_id)
        if not GroupMembership.objects.filter(group=group, user=request.user).exists():
            return Response({"detail": "Forbidden."}, status=403)

        cache_key = group_balance_key(str(group.id))
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached)

        edges: list[TransferEdge] = []
        expenses = Expense.objects.filter(group=group).prefetch_related("splits")
        for exp in expenses:
            for split in exp.splits.all():
                if split.user_id != exp.paid_by_id:
                    edges.append(
                        TransferEdge(
                            from_user=str(split.user_id),
                            to_user=str(exp.paid_by_id),
                            amount=split.amount,
                        )
                    )
        settlements = Settlement.objects.filter(group=group, status=Settlement.Status.CONFIRMED)
        for st in settlements:
            edges.append(
                TransferEdge(
                    from_user=str(st.to_user_id),
                    to_user=str(st.from_user_id),
                    amount=st.amount,
                )
            )

        report = simplify_debts(edges)
        payload = {
            "group_id": str(group.id),
            "currency": group.currency,
            "net_balances": {k: str(v) for k, v in report.net_balances.items()},
            "raw_transaction_count": report.raw_edge_count,
            "simplified_transaction_count": report.simplified_edge_count,
            "transactions_saved": report.transactions_saved,
            "total_volume": str(report.total_volume),
            "zero_sum_verified": report.zero_sum_verified,
            "simplified_transfers": [
                {"from_user": t.from_user, "to_user": t.to_user, "amount": str(t.amount)}
                for t in report.simplified_transfers
            ],
        }
        cache.set(cache_key, payload, timeout=120)
        return Response(payload)
