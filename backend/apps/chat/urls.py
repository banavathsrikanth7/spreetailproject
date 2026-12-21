from __future__ import annotations

from django.urls import path
from rest_framework import generics, serializers
from apps.groups.models import GroupMembership
from .models import ChatMessage


class ChatMessageSerializer(serializers.ModelSerializer):
    sender_name = serializers.CharField(source="sender.full_name", read_only=True)

    class Meta:
        model = ChatMessage
        fields = ("id", "group", "sender", "sender_name", "text", "edited", "deleted", "created_at")


class MessageHistoryView(generics.ListAPIView):
    serializer_class = ChatMessageSerializer

    def get_queryset(self):
        group_id = self.kwargs["group_id"]
        if not GroupMembership.objects.filter(group_id=group_id, user=self.request.user).exists():
            return ChatMessage.objects.none()
        return ChatMessage.objects.filter(group_id=group_id).select_related("sender")


urlpatterns = [
    path("groups/<uuid:group_id>/messages/", MessageHistoryView.as_view(), name="chat-history"),
]
