import sys
import unittest
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from apps.balances.services.debt_simplifier import TransferEdge, simplify_debts


class DebtSimplifierTests(unittest.TestCase):
    def test_cycle_reduction(self):
        # A owes B 500, B owes C 300, C owes A 200 -> net: A=-300, B=+200, C=+100
        edges = [
            TransferEdge("A", "B", Decimal("500.00")),
            TransferEdge("B", "C", Decimal("300.00")),
            TransferEdge("C", "A", Decimal("200.00")),
        ]
        report = simplify_debts(edges)
        self.assertTrue(report.zero_sum_verified)
        self.assertEqual(report.raw_edge_count, 3)
        self.assertEqual(report.simplified_edge_count, 2)
        self.assertEqual(report.transactions_saved, 1)
        self.assertEqual(report.total_volume, Decimal("300.00"))

    def test_zero_balances_yield_no_transfers(self):
        edges = [
            TransferEdge("A", "B", Decimal("100.00")),
            TransferEdge("B", "A", Decimal("100.00")),
        ]
        report = simplify_debts(edges)
        self.assertTrue(report.zero_sum_verified)
        self.assertEqual(report.simplified_transfers, [])

    def test_rejects_float_amounts(self):
        with self.assertRaises(ValueError):
            simplify_debts([TransferEdge("A", "B", 10.5)])  # type: ignore[arg-type]

    def test_rejects_negative_amounts(self):
        with self.assertRaises(ValueError):
            simplify_debts([TransferEdge("A", "B", Decimal("-5.00"))])


if __name__ == "__main__":
    unittest.main()
