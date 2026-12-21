from __future__ import annotations

from django.urls import path
from rest_framework import generics, serializers
from rest_framework.response import Response
from rest_framework.views import APIView
from .models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ("id", "group_id", "notification_type", "title", "message", "is_read", "created_at")
        read_only_fields = ("id", "group_id", "notification_type", "title", "message", "created_at")


class NotificationListView(generics.ListAPIView):
    serializer_class = NotificationSerializer

    def get_queryset(self):
        return Notification.objects.filter(recipient=self.request.user)


class MarkReadView(APIView):
    def post(self, request, pk):
        Notification.objects.filter(id=pk, recipient=request.user).update(is_read=True)
        return Response({"status": "read"})


class MarkAllReadView(APIView):
    def post(self, request):
        count = Notification.objects.filter(recipient=request.user, is_read=False).update(is_read=True)
        return Response({"marked_read": count})


urlpatterns = [
    path("", NotificationListView.as_view(), name="notifications-list"),
    path("<uuid:pk>/read/", MarkReadView.as_view(), name="notification-read"),
    path("mark-all-read/", MarkAllReadView.as_view(), name="notifications-mark-all-read"),
]
