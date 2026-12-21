from __future__ import annotations

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from apps.groups.models import GroupMembership
from .models import ChatMessage

MAX_MESSAGE_LENGTH = 2000


class GroupChatConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self) -> None:
        self.user = self.scope.get("user")
        self.group_id = str(self.scope["url_route"]["kwargs"]["group_id"])
        self.room_name = f"group_chat_{self.group_id}"

        if not self.user or not self.user.is_authenticated:
            await self.close(code=4401)
            return

        if not await self._is_member(self.group_id, str(self.user.id)):
            await self.close(code=4403)
            return

        await self.channel_layer.group_add(self.room_name, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code: int) -> None:
        if hasattr(self, "room_name"):
            await self.channel_layer.group_discard(self.room_name, self.channel_name)

    async def receive_json(self, content: dict, **kwargs) -> None:
        text = str(content.get("text", "")).strip()
        if not text or len(text) > MAX_MESSAGE_LENGTH:
            await self.send_json({"error": "Message must be between 1 and 2,000 characters."})
            return

        msg = await self._save_message(self.group_id, str(self.user.id), text)
        await self.channel_layer.group_send(
            self.room_name,
            {
                "type": "chat.message",
                "payload": {
                    "id": str(msg.id),
                    "group_id": self.group_id,
                    "sender_id": str(self.user.id),
                    "sender_name": self.user.full_name,
                    "text": msg.text,
                    "created_at": msg.created_at.isoformat(),
                },
            },
        )

    async def chat_message(self, event: dict) -> None:
        await self.send_json(event["payload"])

    @database_sync_to_async
    def _is_member(self, group_id: str, user_id: str) -> bool:
        return GroupMembership.objects.filter(group_id=group_id, user_id=user_id).exists()

    @database_sync_to_async
    def _save_message(self, group_id: str, user_id: str, text: str) -> ChatMessage:
        return ChatMessage.objects.create(group_id=group_id, sender_id=user_id, text=text)
