from __future__ import annotations

from typing import Any
from rest_framework.response import Response
from rest_framework.views import exception_handler


def spreetail_exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    response = exception_handler(exc, context)
    if response is None:
        return None
    return Response(
        {
            "success": False,
            "status_code": response.status_code,
            "error": response.data,
        },
        status=response.status_code,
    )
