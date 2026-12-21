from __future__ import annotations

import logging
from celery import shared_task
from apps.expenses.models import Expense
from .models import Notification

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3, default_retry_delay=30)
def dispatch_expense_notification(self, expense_id: str, action: str = "expense_created") -> int:
    try:
        expense = Expense.objects.select_related("group", "created_by").get(id=expense_id)
        member_ids = expense.group.memberships.exclude(user_id=expense.created_by_id).values_list(
            "user_id", flat=True
        )
        notifs = [
            Notification(
                recipient_id=uid,
                group_id=expense.group_id,
                notification_type=action,
                title="Expense updated" if action == "expense_updated" else "New expense added",
                message=f'{expense.created_by.full_name} added "{expense.title}" ({expense.currency} {expense.amount}).',
            )
            for uid in member_ids
        ]
        Notification.objects.bulk_create(notifs)
        return len(notifs)
    except Exception as exc:
        logger.exception("Failed dispatching notification for expense %s", expense_id)
        raise self.retry(exc=exc, countdown=2 ** self.request.retries * 15)


@shared_task
def send_daily_summaries() -> str:
    logger.info("Running scheduled daily expense summary job")
    return "completed"


@shared_task
def send_weekly_reports() -> str:
    logger.info("Running scheduled weekly financial report job")
    return "completed"
