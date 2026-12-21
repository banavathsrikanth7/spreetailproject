from __future__ import annotations

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from common.cache import invalidate_group_cache
from apps.groups.models import ActivityLog, GroupMembership
from .models import Settlement


class SettlementSerializer(serializers.ModelSerializer):
    class Meta:
        model = Settlement
        fields = (
            "id", "group", "from_user", "to_user", "amount", "currency",
            "status", "note", "idempotency_key", "created_by",
            "confirmed_at", "created_at", "updated_at",
        )
        read_only_fields = ("id", "status", "created_by", "confirmed_at", "created_at", "updated_at")


class SettlementViewSet(viewsets.ModelViewSet):
    serializer_class = SettlementSerializer
    filterset_fields = ("group", "status", "from_user", "to_user")

    def get_queryset(self):
        return Settlement.objects.filter(group__memberships__user=self.request.user).distinct()

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        idempotency_key = str(request.headers.get("Idempotency-Key") or request.data.get("idempotency_key") or "").strip()
        if not idempotency_key:
            return Response({"detail": "Idempotency-Key header is required."}, status=status.HTTP_400_BAD_REQUEST)

        # Idempotent replay guard
        existing = Settlement.objects.filter(idempotency_key=idempotency_key).first()
        if existing:
            return Response(SettlementSerializer(existing).data, status=status.HTTP_200_OK)

        serializer = self.get_serializer(data={**request.data, "idempotency_key": idempotency_key})
        serializer.is_valid(raise_exception=True)
        group = serializer.validated_data["group"]
        if not GroupMembership.objects.filter(group=group, user=request.user).exists():
            return Response({"detail": "Not a member of this group."}, status=status.HTTP_403_FORBIDDEN)

        settlement = serializer.save(created_by=request.user, status=Settlement.Status.PENDING)
        ActivityLog.objects.create(
            group=group,
            actor=request.user,
            action_type="settlement_created",
            summary=f"Created settlement {settlement.from_user_id} -> {settlement.to_user_id}",
            entity_id=str(settlement.id),
            amount=settlement.amount,
            currency=settlement.currency,
        )
        return Response(SettlementSerializer(settlement).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def confirm(self, request, pk=None):
        settlement = Settlement.objects.select_for_update().get(pk=pk)
        if not GroupMembership.objects.filter(group=settlement.group, user=request.user).exists():
            return Response({"detail": "Forbidden."}, status=403)
        if settlement.status != Settlement.Status.PENDING:
            return Response({"detail": "Only pending settlements can be confirmed."}, status=409)

        settlement.status = Settlement.Status.CONFIRMED
        settlement.confirmed_at = timezone.now()
        settlement.save(update_fields=["status", "confirmed_at", "updated_at"])
        ActivityLog.objects.create(
            group=settlement.group,
            actor=request.user,
            action_type="settlement_confirmed",
            summary="Confirmed settlement",
            entity_id=str(settlement.id),
            amount=settlement.amount,
            currency=settlement.currency,
        )
        member_ids = list(settlement.group.memberships.values_list("user_id", flat=True))
        invalidate_group_cache(str(settlement.group_id), [str(uid) for uid in member_ids])
        return Response(SettlementSerializer(settlement).data)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def cancel(self, request, pk=None):
        settlement = Settlement.objects.select_for_update().get(pk=pk)
        if not GroupMembership.objects.filter(group=settlement.group, user=request.user).exists():
            return Response({"detail": "Forbidden."}, status=403)
        if settlement.status != Settlement.Status.PENDING:
            return Response({"detail": "Only pending settlements can be cancelled."}, status=409)

        settlement.status = Settlement.Status.CANCELLED
        settlement.save(update_fields=["status", "updated_at"])
        ActivityLog.objects.create(
            group=settlement.group,
            actor=request.user,
            action_type="settlement_cancelled",
            summary="Cancelled settlement",
            entity_id=str(settlement.id),
            amount=settlement.amount,
            currency=settlement.currency,
        )
        return Response(SettlementSerializer(settlement).data)
