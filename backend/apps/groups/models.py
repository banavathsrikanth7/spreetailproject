from __future__ import annotations

import secrets
import uuid
from django.conf import settings
from django.db import models


def _default_invite_code() -> str:
    return secrets.token_hex(4).upper()


class Group(models.Model):
    class GroupType(models.TextChoices):
        TRIP = "Trip", "Trip"
        HOME = "Home", "Home"
        FAMILY = "Family", "Family"
        FRIENDS = "Friends", "Friends"
        COUPLE = "Couple", "Couple"
        OFFICE = "Office", "Office"
        CUSTOM = "Custom", "Custom"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True, default="")
    group_type = models.CharField(max_length=20, choices=GroupType.choices, default=GroupType.FRIENDS)
    currency = models.CharField(max_length=3, default="INR")
    cover_image = models.ImageField(upload_to="groups/", null=True, blank=True)
    invite_code = models.CharField(max_length=24, unique=True, default=_default_invite_code, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_groups"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "groups_group"
        ordering = ["-updated_at"]

    def __str__(self) -> str:
        return self.name


class GroupMembership(models.Model):
    class Role(models.TextChoices):
        ADMIN = "admin", "Group Admin"
        MEMBER = "member", "Group Member"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="group_memberships"
    )
    role = models.CharField(max_length=16, choices=Role.choices, default=Role.MEMBER)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "groups_membership"
        constraints = [
            models.UniqueConstraint(fields=["group", "user"], name="uniq_group_membership")
        ]
        indexes = [models.Index(fields=["user", "group"])]


class GroupInvitation(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        REJECTED = "rejected", "Rejected"
        EXPIRED = "expired", "Expired"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="invitations")
    invited_email = models.EmailField(db_index=True)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="sent_invitations"
    )
    token = models.CharField(max_length=64, unique=True, default=secrets.token_urlsafe)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "groups_invitation"
        indexes = [models.Index(fields=["invited_email", "status"])]


class ActivityLog(models.Model):
    """Immutable financial audit log entry for a group."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="activities")
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="activity_logs"
    )
    action_type = models.CharField(max_length=48)
    summary = models.CharField(max_length=320)
    entity_id = models.CharField(max_length=64, blank=True, default="")
    amount = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    currency = models.CharField(max_length=3, default="INR")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "groups_activity_log"
        ordering = ["-created_at"]
