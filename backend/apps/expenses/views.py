from __future__ import annotations

from decimal import Decimal
from django.db import transaction
from rest_framework import serializers, viewsets
from common.cache import invalidate_group_cache
from apps.groups.models import ActivityLog, GroupMembership
from apps.notifications.tasks import dispatch_expense_notification
from .models import Expense, ExpenseSplit
from .services.expense_calculator import AllocationInput, calculate_splits


class ExpenseSplitSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExpenseSplit
        fields = ("id", "user", "amount", "allocation_value")
        read_only_fields = ("id", "amount")


class ExpenseSerializer(serializers.ModelSerializer):
    splits = ExpenseSplitSerializer(many=True, read_only=True)
    allocations = serializers.ListField(write_only=True, child=serializers.DictField())

    class Meta:
        model = Expense
        fields = (
            "id", "group", "title", "description", "amount", "currency",
            "category", "split_method", "paid_by", "created_by",
            "expense_date", "receipt", "splits", "allocations",
            "created_at", "updated_at",
        )
        read_only_fields = ("id", "created_by", "created_at", "updated_at")


class ExpenseViewSet(viewsets.ModelViewSet):
    serializer_class = ExpenseSerializer
    filterset_fields = ("group", "category", "split_method", "paid_by")
    search_fields = ("title", "description", "category")
    ordering_fields = ("expense_date", "amount", "created_at")

    def get_queryset(self):
        return (
            Expense.objects.filter(group__memberships__user=self.request.user)
            .select_related("group", "paid_by")
            .prefetch_related("splits__user")
            .distinct()
        )

    @transaction.atomic
    def perform_create(self, serializer):
        allocations_raw = serializer.validated_data.pop("allocations")
        group = serializer.validated_data["group"]
        if not GroupMembership.objects.filter(group=group, user=self.request.user).exists():
            raise serializers.ValidationError("You are not a member of this group.")

        inputs = [
            AllocationInput(user_id=str(item["user_id"]), value=Decimal(str(item.get("value", "1"))))
            for item in allocations_raw
        ]
        computed = calculate_splits(
            total_amount=serializer.validated_data["amount"],
            method=serializer.validated_data["split_method"],
            participants=inputs,
        )
        expense = serializer.save(created_by=self.request.user)
        ExpenseSplit.objects.bulk_create(
            [
                ExpenseSplit(
                    expense=expense,
                    user_id=out.user_id,
                    amount=out.amount,
                    allocation_value=out.raw_value,
                )
                for out in computed
            ]
        )
        ActivityLog.objects.create(
            group=group,
            actor=self.request.user,
            action_type="expense_created",
            summary=f'Added expense "{expense.title}"',
            entity_id=str(expense.id),
            amount=expense.amount,
            currency=expense.currency,
        )
        member_ids = list(group.memberships.values_list("user_id", flat=True))
        invalidate_group_cache(str(group.id), [str(uid) for uid in member_ids])
        dispatch_expense_notification.delay(str(expense.id), "expense_created")
