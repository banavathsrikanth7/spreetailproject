import sys
import unittest
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from apps.expenses.services.expense_calculator import AllocationInput, calculate_splits


class ExpenseCalculatorTests(unittest.TestCase):
    def test_equal_split_remainder_conservation(self):
        out = calculate_splits(
            Decimal("100.00"),
            "equal",
            [AllocationInput("u1"), AllocationInput("u2"), AllocationInput("u3")],
        )
        self.assertEqual([o.amount for o in out], [Decimal("33.34"), Decimal("33.33"), Decimal("33.33")])
        self.assertEqual(sum(o.amount for o in out), Decimal("100.00"))

    def test_unequal_split_exact_match_and_mismatch(self):
        out = calculate_splits(
            Decimal("1200.00"),
            "unequal",
            [
                AllocationInput("A", Decimal("500.00")),
                AllocationInput("B", Decimal("300.00")),
                AllocationInput("C", Decimal("400.00")),
            ],
        )
        self.assertEqual(sum(o.amount for o in out), Decimal("1200.00"))
        with self.assertRaises(ValueError):
            calculate_splits(
                Decimal("1200.00"),
                "unequal",
                [AllocationInput("A", Decimal("500.00")), AllocationInput("B", Decimal("300.00"))],
            )

    def test_percentage_split_validation(self):
        out = calculate_splits(
            Decimal("1000.00"),
            "percentage",
            [
                AllocationInput("A", Decimal("50")),
                AllocationInput("B", Decimal("30")),
                AllocationInput("C", Decimal("20")),
            ],
        )
        self.assertEqual([o.amount for o in out], [Decimal("500.00"), Decimal("300.00"), Decimal("200.00")])
        with self.assertRaises(ValueError):
            calculate_splits(
                Decimal("1000.00"),
                "percentage",
                [AllocationInput("A", Decimal("50")), AllocationInput("B", Decimal("40"))],
            )

    def test_shares_split_proportional(self):
        out = calculate_splits(
            Decimal("1200.00"),
            "shares",
            [
                AllocationInput("A", Decimal("2")),
                AllocationInput("B", Decimal("1")),
                AllocationInput("C", Decimal("3")),
            ],
        )
        self.assertEqual([o.amount for o in out], [Decimal("400.00"), Decimal("200.00"), Decimal("600.00")])

    def test_rejects_float_total(self):
        with self.assertRaises(ValueError):
            calculate_splits(100.0, "equal", [AllocationInput("A")])  # type: ignore[arg-type]


if __name__ == "__main__":
    unittest.main()
