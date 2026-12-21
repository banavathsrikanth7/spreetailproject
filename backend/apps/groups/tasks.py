from __future__ import annotations

import logging
from celery import shared_task
from django.core.mail import send_mail
from django.utils import timezone
from .models import GroupInvitation

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3, default_retry_delay=30)
def send_invitation_email(self, invitation_id: str) -> None:
    try:
        invite = GroupInvitation.objects.select_related("group", "invited_by").get(id=invitation_id)
        if invite.status != GroupInvitation.Status.PENDING:
            return
        send_mail(
            subject=f"Invitation to join {invite.group.name} on Spreetail",
            message=(
                f"{invite.invited_by.full_name} invited you to join '{invite.group.name}'.\n"
                f"Invite token: {invite.token}"
            ),
            from_email=None,
            recipient_list=[invite.invited_email],
            fail_silently=False,
        )
    except Exception as exc:
        logger.exception("Failed sending invitation email %s", invitation_id)
        raise self.retry(exc=exc, countdown=2 ** self.request.retries * 15)


@shared_task
def cleanup_expired_invitations() -> int:
    return GroupInvitation.objects.filter(
        status=GroupInvitation.Status.PENDING,
        expires_at__lt=timezone.now(),
    ).update(status=GroupInvitation.Status.EXPIRED)
