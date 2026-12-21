"""Dedicated Expense Splitting Service using pure Decimal/integer minor-unit arithmetic.

Never uses floating-point arithmetic. Guarantees sum(allocations) == total down to 0.01.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, ROUND_DOWN
from typing import Literal

SplitMethod = Literal["equal", "unequal", "percentage", "shares"]
QUANT = Decimal("0.01")


@dataclass(frozen=True)
class AllocationInput:
    user_id: str
    value: Decimal = Decimal("1")


@dataclass(frozen=True)
class AllocationOutput:
    user_id: str
    amount: Decimal
    raw_value: Decimal


def _to_minor_units(amount: Decimal) -> int:
    quantized = amount.quantize(QUANT)
    if quantized != amount:
        raise ValueError(f"Amount {amount} exceeds 2 decimal places.")
    return int(quantized * 100)


def _from_minor_units(minor: int) -> Decimal:
    return (Decimal(minor) / Decimal(100)).quantize(QUANT)


def calculate_splits(
    total_amount: Decimal,
    method: SplitMethod,
    participants: list[AllocationInput],
) -> list[AllocationOutput]:
    if not isinstance(total_amount, Decimal):
        raise ValueError("total_amount must be a Decimal instance, never float.")
    if total_amount <= Decimal("0.00"):
        raise ValueError("Expense amount must be strictly positive.")
    if not participants:
        raise ValueError("At least one participant is required.")

    seen: set[str] = set()
    for p in participants:
        if p.user_id in seen:
            raise ValueError(f"Duplicate participant: {p.user_id}")
        seen.add(p.user_id)

    total_minor = _to_minor_units(total_amount)

    if method == "equal":
        n = len(participants)
        base, rem = divmod(total_minor, n)
        outputs = [
            AllocationOutput(
                user_id=p.user_id,
                amount=_from_minor_units(base + (1 if idx < rem else 0)),
                raw_value=Decimal("1"),
            )
            for idx, p in enumerate(participants)
        ]
    elif method == "unequal":
        outputs = []
        running = 0
        for p in participants:
            if p.value < Decimal("0.00"):
                raise ValueError(f"Allocation for {p.user_id} cannot be negative.")
            minor = _to_minor_units(p.value)
            running += minor
            outputs.append(
                AllocationOutput(user_id=p.user_id, amount=_from_minor_units(minor), raw_value=p.value)
            )
        if running != total_minor:
            raise ValueError(
                f"Unequal allocations ({_from_minor_units(running)}) must equal total ({total_amount})."
            )
    elif method == "percentage":
        pct_sum = sum((p.value for p in participants), Decimal("0"))
        if pct_sum != Decimal("100"):
            raise ValueError(f"Percentages must sum to 100 (got {pct_sum}).")
        outputs = _distribute_proportional(total_minor, participants, Decimal("100"))
    elif method == "shares":
        if any(p.value < Decimal("0") for p in participants):
            raise ValueError("Shares cannot be negative.")
        share_sum = sum((p.value for p in participants), Decimal("0"))
        if share_sum <= Decimal("0"):
            raise ValueError("Total shares must be greater than zero.")
        outputs = _distribute_proportional(total_minor, participants, share_sum)
    else:
        raise ValueError(f"Unsupported split method: {method}")

    assert sum((o.amount for o in outputs), Decimal("0.00")) == total_amount.quantize(QUANT)
    return outputs


def _distribute_proportional(
    total_minor: int,
    participants: list[AllocationInput],
    denominator: Decimal,
) -> list[AllocationOutput]:
    interim: list[tuple[int, AllocationInput, int, Decimal]] = []
    allocated = 0
    for idx, p in enumerate(participants):
        exact = (Decimal(total_minor) * p.value) / denominator
        floored = int(exact.to_integral_value(rounding=ROUND_DOWN))
        rem = exact - Decimal(floored)
        allocated += floored
        interim.append((idx, p, floored, rem))

    leftover = total_minor - allocated
    # Largest-remainder distribution tie-broken deterministically by participant index
    ranked = sorted(interim, key=lambda item: (-item[3], item[0]))
    adjustments: dict[int, int] = {}
    for i in range(leftover):
        target_idx = ranked[i % len(ranked)][0]
        adjustments[target_idx] = adjustments.get(target_idx, 0) + 1

    return [
        AllocationOutput(
            user_id=p.user_id,
            amount=_from_minor_units(floored + adjustments.get(idx, 0)),
            raw_value=p.value,
        )
        for idx, p, floored, _ in interim
    ]
