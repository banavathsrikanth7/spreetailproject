from django.urls import path
from apps.chat.consumers import GroupChatConsumer

websocket_urlpatterns = [
    path("ws/groups/<uuid:group_id>/chat/", GroupChatConsumer.as_asgi()),
]
