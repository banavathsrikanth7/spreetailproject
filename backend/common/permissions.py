from __future__ import annotations

from rest_framework import permissions
from apps.groups.models import GroupMembership


class IsGroupMember(permissions.BasePermission):
    """Allow access only to active members of the target group."""

    def has_object_permission(self, request, view, obj) -> bool:
        group = getattr(obj, "group", obj)
        return GroupMembership.objects.filter(
            group=group, user=request.user
        ).exists()


class IsGroupAdmin(permissions.BasePermission):
    """Allow mutating actions only to group administrators."""

    def has_object_permission(self, request, view, obj) -> bool:
        group = getattr(obj, "group", obj)
        return GroupMembership.objects.filter(
            group=group, user=request.user, role=GroupMembership.Role.ADMIN
        ).exists()
