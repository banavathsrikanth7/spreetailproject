from __future__ import annotations

from django.core.cache import cache


def group_balance_key(group_id: str) -> str:
    return f"spreetail:v2:group:{group_id}:balances"


def group_summary_key(group_id: str) -> str:
    return f"spreetail:v2:group:{group_id}:summary"


def user_dashboard_key(user_id: str) -> str:
    return f"spreetail:v2:user:{user_id}:dashboard"


def user_analytics_key(user_id: str, currency: str) -> str:
    return f"spreetail:v2:user:{user_id}:analytics:{currency}"


def invalidate_group_cache(group_id: str, member_user_ids: list[str] | None = None) -> None:
    """Invalidate Redis entries immediately after financial mutations."""
    keys = [group_balance_key(group_id), group_summary_key(group_id)]
    if member_user_ids:
        for uid in member_user_ids:
            keys.append(user_dashboard_key(str(uid)))
            for cur in ("INR", "USD", "EUR", "GBP"):
                keys.append(user_analytics_key(str(uid), cur))
    cache.delete_many(keys)
