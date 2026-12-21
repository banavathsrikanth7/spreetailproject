# Debt Simplification Algorithm

Implemented identically in:
- TypeScript (live app): `src/lib/debtSimplifier.ts`
- Python (Django backend): `backend/apps/balances/services/debt_simplifier.py`

## Algorithm (Greedy Two-Pointer Matching)
1. Accumulate net balance for each participant using exact integer minor units / `Decimal` from all expenses and **confirmed** settlements only (`pending`/`cancelled` settlements never affect balances).
2. Assert zero-sum conservation: `∑ net_balances == 0`.
3. Partition participants into **debtors** (`net < 0`, stored as positive owed magnitude) and **creditors** (`net > 0`).
4. Sort both lists deterministically descending by remaining magnitude (tie-broken by ID).
5. Iteratively match largest debtor `d` with largest creditor `c` for `min(d.remaining, c.remaining)` and advance exhausted pointer(s).

## Worked Example
- A owes B ₹500
- B owes C ₹300
- C owes A ₹200

Net positions:
- `A = -₹300` (debtor)
- `B = +₹200` (creditor)
- `C = +₹100` (creditor)

Result:
- **Before (pairwise edges):** 3 transfers
- **After (simplified):** 2 transfers (`A → B: ₹200`, `A → C: ₹100`)
- **Total value preserved:** `₹300.00`

## Complexity & Limitations
- **Time:** `O(N log N)` for sorting + `O(N)` two-pointer sweep.
- **Space:** `O(N)`.
- **Upper bound:** At most `N - 1` transfers for `N` non-zero participants.
- **Optimality note:** Finding the absolute global minimum number of edges via exact subset-sum partitioning is NP-hard; this greedy strategy does **not** claim global NP-hard optimality.
