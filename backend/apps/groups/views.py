from __future__ import annotations

from datetime import timedelta
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from common.permissions import IsGroupAdmin, IsGroupMember
from .models import ActivityLog, Group, GroupInvitation, GroupMembership
from .tasks import send_invitation_email


class GroupMembershipSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(source="user.email", read_only=True)
    full_name = serializers.CharField(source="user.full_name", read_only=True)

    class Meta:
        model = GroupMembership
        fields = ("id", "user", "full_name", "email", "role", "joined_at")
        read_only_fields = ("id", "joined_at")


class GroupSerializer(serializers.ModelSerializer):
    memberships = GroupMembershipSerializer(many=True, read_only=True)

    class Meta:
        model = Group
        fields = (
            "id", "name", "description", "group_type", "currency",
            "invite_code", "created_by", "memberships", "created_at", "updated_at",
        )
        read_only_fields = ("id", "invite_code", "created_by", "created_at", "updated_at")


class GroupViewSet(viewsets.ModelViewSet):
    serializer_class = GroupSerializer
    search_fields = ("name", "description")
    filterset_fields = ("group_type", "currency")

    def get_queryset(self):
        return (
            Group.objects.filter(memberships__user=self.request.user)
            .prefetch_related("memberships__user")
            .distinct()
        )

    def get_permissions(self):
        if self.action in ("update", "partial_update", "destroy", "remove_member"):
            return [IsGroupAdmin()]
        if self.action in ("retrieve", "activity"):
            return [IsGroupMember()]
        return super().get_permissions()

    @transaction.atomic
    def perform_create(self, serializer):
        group = serializer.save(created_by=self.request.user)
        GroupMembership.objects.create(
            group=group, user=self.request.user, role=GroupMembership.Role.ADMIN
        )
        ActivityLog.objects.create(
            group=group,
            actor=self.request.user,
            action_type="group_created",
            summary=f'Created group "{group.name}"',
            entity_id=str(group.id),
            currency=group.currency,
        )

    @action(detail=True, methods=["post"])
    def invite(self, request, pk=None):
        group = self.get_object()
        email = str(request.data.get("email", "")).strip().lower()
        if not email:
            return Response({"detail": "Email is required."}, status=status.HTTP_400_BAD_REQUEST)
        invite = GroupInvitation.objects.create(
            group=group,
            invited_email=email,
            invited_by=request.user,
            expires_at=timezone.now() + timedelta(days=7),
        )
        send_invitation_email.delay(str(invite.id))
        return Response({"id": str(invite.id), "token": invite.token, "status": invite.status}, status=201)

    @action(detail=False, methods=["post"])
    @transaction.atomic
    def join(self, request):
        invite_code = str(request.data.get("invite_code", "")).strip().upper()
        group = get_object_or_404(Group, invite_code=invite_code)
        _, created = GroupMembership.objects.get_or_create(
            group=group, user=request.user, defaults={"role": GroupMembership.Role.MEMBER}
        )
        if created:
            ActivityLog.objects.create(
                group=group,
                actor=request.user,
                action_type="member_added",
                summary=f"{request.user.full_name} joined via invite code",
                entity_id=str(request.user.id),
                currency=group.currency,
            )
        return Response(GroupSerializer(group).data)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def leave(self, request, pk=None):
        group = self.get_object()
        if group.created_by_id == request.user.id:
            return Response({"detail": "Group creator cannot leave without transferring ownership."}, status=400)
        GroupMembership.objects.filter(group=group, user=request.user).delete()
        return Response({"detail": "Left group."})

    @action(detail=True, methods=["post"], url_path="remove-member")
    @transaction.atomic
    def remove_member(self, request, pk=None):
        group = self.get_object()
        user_id = request.data.get("user_id")
        if str(user_id) == str(group.created_by_id):
            return Response({"detail": "Cannot remove the group owner."}, status=400)
        deleted, _ = GroupMembership.objects.filter(group=group, user_id=user_id).delete()
        if not deleted:
            return Response({"detail": "Member not found."}, status=404)
        return Response({"detail": "Member removed."})
