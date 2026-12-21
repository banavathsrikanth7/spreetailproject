from __future__ import annotations

import uuid
from decimal import Decimal
from django.conf import settings
from django.db import models
from apps.groups.models import Group


class Expense(models.Model):
    class SplitMethod(models.TextChoices):
        EQUAL = "equal", "Equal"
        UNEQUAL = "unequal", "Unequal"
        PERCENTAGE = "percentage", "Percentage"
        SHARES = "shares", "Shares"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="expenses")
    title = models.CharField(max_length=140)
    description = models.TextField(blank=True, default="")
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    category = models.CharField(max_length=40, default="Other", db_index=True)
    split_method = models.CharField(max_length=16, choices=SplitMethod.choices, default=SplitMethod.EQUAL)
    paid_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="expenses_paid"
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="expenses_created"
    )
    expense_date = models.DateField(db_index=True)
    receipt = models.FileField(upload_to="receipts/", null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "expenses_expense"
        ordering = ["-expense_date", "-created_at"]
        constraints = [
            models.CheckConstraint(condition=models.Q(amount__gt=Decimal("0.00")), name="chk_expense_amount_positive")
        ]
        indexes = [models.Index(fields=["group", "expense_date"])]


class ExpenseSplit(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    expense = models.ForeignKey(Expense, on_delete=models.CASCADE, related_name="splits")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="expense_splits"
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    allocation_value = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal("1"))

    class Meta:
        db_table = "expenses_split"
        constraints = [
            models.UniqueConstraint(fields=["expense", "user"], name="uniq_expense_split_user"),
            models.CheckConstraint(condition=models.Q(amount__gte=Decimal("0.00")), name="chk_split_non_negative"),
        ]
