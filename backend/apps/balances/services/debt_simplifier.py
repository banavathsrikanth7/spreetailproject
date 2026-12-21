"""Intelligent Debt Simplification Engine (Spreetail 2.0).

Implements a deterministic greedy two-pointer strategy matching the largest debtor
with the largest creditor using exact Decimal arithmetic (never floats).

Complexity:
    - Time:  O(N log N) where N is the number of members with non-zero net balance.
    - Space: O(N) auxiliary storage for debtor/creditor arrays and at most N - 1 edges.

Important Note:
    This greedy algorithm guarantees at most N - 1 transfers while strictly preserving
    total monetary value (sum of net balances == Decimal("0.00")). It does NOT claim
    NP-hard global minimum-edge optimality across arbitrary subset-sum decompositions.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

QUANT = Decimal("0.01")


@dataclass(frozen=True)
class TransferEdge:
    from_user: str
    to_user: str
    amount: Decimal


@dataclass(frozen=True)
class SimplificationReport:
    net_balances: dict[str, Decimal]
    raw_edge_count: int
    simplified_transfers: list[TransferEdge]
    simplified_edge_count: int
    transactions_saved: int
    total_volume: Decimal
    zero_sum_verified: bool


def simplify_debts(
    pairwise_debts: list[TransferEdge],
) -> SimplificationReport:
    """Reduce a list of directed debt edges into a simplified transfer plan."""
    net: dict[str, Decimal] = {}
    for edge in pairwise_debts:
        if not isinstance(edge.amount, Decimal):
            raise ValueError("TransferEdge.amount must be a Decimal instance.")
        if edge.amount < Decimal("0.00"):
            raise ValueError("Debt edge amount cannot be negative.")
        if edge.amount == Decimal("0.00") or edge.from_user == edge.to_user:
            continue
        amt = edge.amount.quantize(QUANT)
        net[edge.from_user] = net.get(edge.from_user, Decimal("0.00")) - amt
        net[edge.to_user] = net.get(edge.to_user, Decimal("0.00")) + amt

    total_net = sum(net.values(), Decimal("0.00"))
    zero_sum_verified = total_net == Decimal("0.00")
    if not zero_sum_verified:
        raise ValueError(f"Zero-sum invariant violated: sum(net)={total_net}")

    debtors: list[list] = sorted(
        ([uid, -bal] for uid, bal in net.items() if bal < Decimal("0.00")),
        key=lambda item: (-item[1], item[0]),
    )
    creditors: list[list] = sorted(
        ([uid, bal] for uid, bal in net.items() if bal > Decimal("0.00")),
        key=lambda item: (-item[1], item[0]),
    )

    transfers: list[TransferEdge] = []
    i = 0
    j = 0
    while i < len(debtors) and j < len(creditors):
        d_user, d_rem = debtors[i]
        c_user, c_rem = creditors[j]
        settle = min(d_rem, c_rem)
        if settle > Decimal("0.00"):
            transfers.append(TransferEdge(from_user=d_user, to_user=c_user, amount=settle))
        debtors[i][1] = d_rem - settle
        creditors[j][1] = c_rem - settle
        if debtors[i][1] == Decimal("0.00"):
            i += 1
        if creditors[j][1] == Decimal("0.00"):
            j += 1

    raw_count = sum(1 for e in pairwise_debts if e.amount > Decimal("0.00") and e.from_user != e.to_user)
    return SimplificationReport(
        net_balances=net,
        raw_edge_count=raw_count,
        simplified_transfers=transfers,
        simplified_edge_count=len(transfers),
        transactions_saved=max(0, raw_count - len(transfers)),
        total_volume=sum((t.amount for t in transfers), Decimal("0.00")),
        zero_sum_verified=zero_sum_verified,
    )
