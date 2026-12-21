import assert from 'node:assert/strict';
import { parseAmountToMinor, parsePercentageToBps, formatMinor } from '../src/lib/money.ts';
import { calculateExpenseSplits } from '../src/lib/expenseSplitter.ts';
import { simplifyGroupDebts } from '../src/lib/debtSimplifier.ts';
import type { ExpenseRecord, GroupMemberRecord, SettlementRecord } from '../src/types/domain.ts';

// 1. Money parsing & formatting (zero float arithmetic)
assert.equal(parseAmountToMinor('1200.50', 'INR'), 120050);
assert.equal(parseAmountToMinor('0.01', 'USD'), 1);
assert.equal(parseAmountToMinor('1,500', 'INR'), 150000);
assert.throws(() => parseAmountToMinor('-10', 'INR'));
assert.throws(() => parseAmountToMinor('10.123', 'INR'));
assert.equal(parsePercentageToBps('33.33'), 3333);
assert.equal(parsePercentageToBps('50'), 5000);
assert.equal(formatMinor(-125050, 'USD'), '-$1,250.50');
assert.equal(formatMinor(50000, 'INR', { signed: true }), '+₹500.00');

// 2. Equal splitting with remainder conservation
const eq = calculateExpenseSplits(10000, 'equal', [
  { memberId: 'a', displayName: 'A', rawValue: 1 },
  { memberId: 'b', displayName: 'B', rawValue: 1 },
  { memberId: 'c', displayName: 'C', rawValue: 1 },
]);
assert.deepEqual(
  eq.splits.map((s) => s.amountMinor),
  [3334, 3333, 3333],
);
assert.equal(eq.totalAllocatedMinor, 10000);
assert.equal(eq.invariantValid, true);

// 3. Unequal splitting validation
const uneq = calculateExpenseSplits(120000, 'unequal', [
  { memberId: 'a', displayName: 'A', rawValue: 50000 },
  { memberId: 'b', displayName: 'B', rawValue: 30000 },
  { memberId: 'c', displayName: 'C', rawValue: 40000 },
]);
assert.equal(uneq.totalAllocatedMinor, 120000);
assert.throws(() =>
  calculateExpenseSplits(120000, 'unequal', [
    { memberId: 'a', displayName: 'A', rawValue: 50000 },
    { memberId: 'b', displayName: 'B', rawValue: 30000 },
  ]),
);

// 4. Percentage splitting with largest-remainder distribution
const pct = calculateExpenseSplits(10000, 'percentage', [
  { memberId: 'a', displayName: 'A', rawValue: 3334 },
  { memberId: 'b', displayName: 'B', rawValue: 3333 },
  { memberId: 'c', displayName: 'C', rawValue: 3333 },
]);
assert.equal(pct.splits.reduce((s, x) => s + x.amountMinor, 0), 10000);
assert.throws(() =>
  calculateExpenseSplits(10000, 'percentage', [
    { memberId: 'a', displayName: 'A', rawValue: 5000 },
    { memberId: 'b', displayName: 'B', rawValue: 4000 },
  ]),
);

// 5. Shares splitting
const shr = calculateExpenseSplits(120000, 'shares', [
  { memberId: 'a', displayName: 'A', rawValue: 2 },
  { memberId: 'b', displayName: 'B', rawValue: 1 },
  { memberId: 'c', displayName: 'C', rawValue: 3 },
]);
assert.deepEqual(
  shr.splits.map((s) => s.amountMinor),
  [40000, 20000, 60000],
);

// 6. Debt simplification cycle (A owes B 500, B owes C 300, C owes A 200)
const members: GroupMemberRecord[] = [
  { id: 'A', memberId: 'A', userId: 'A', displayName: 'A', email: '', role: 'admin', isPlaceholder: false, joinedAtMs: 0 },
  { id: 'B', memberId: 'B', userId: 'B', displayName: 'B', email: '', role: 'member', isPlaceholder: false, joinedAtMs: 0 },
  { id: 'C', memberId: 'C', userId: 'C', displayName: 'C', email: '', role: 'member', isPlaceholder: false, joinedAtMs: 0 },
];
const expenses: ExpenseRecord[] = [
  {
    id: 'e1', groupId: 'g', title: '1', description: '', amountMinor: 50000, currency: 'INR',
    category: 'Other', splitMethod: 'unequal', paidByMemberId: 'B', paidByName: 'B', date: '2026-12-01',
    splits: [{ memberId: 'A', displayName: 'A', amountMinor: 50000, value: 50000 }],
    createdByUid: 'B', createdAtMs: 0, updatedAtMs: 0,
  },
  {
    id: 'e2', groupId: 'g', title: '2', description: '', amountMinor: 30000, currency: 'INR',
    category: 'Other', splitMethod: 'unequal', paidByMemberId: 'C', paidByName: 'C', date: '2026-12-01',
    splits: [{ memberId: 'B', displayName: 'B', amountMinor: 30000, value: 30000 }],
    createdByUid: 'C', createdAtMs: 0, updatedAtMs: 0,
  },
  {
    id: 'e3', groupId: 'g', title: '3', description: '', amountMinor: 20000, currency: 'INR',
    category: 'Other', splitMethod: 'unequal', paidByMemberId: 'A', paidByName: 'A', date: '2026-12-01',
    splits: [{ memberId: 'C', displayName: 'C', amountMinor: 20000, value: 20000 }],
    createdByUid: 'A', createdAtMs: 0, updatedAtMs: 0,
  },
];
const res = simplifyGroupDebts(members, expenses, [], 'INR');
assert.equal(res.zeroSumVerified, true);
assert.equal(res.rawTransactionCount, 3);
assert.equal(res.simplifiedTransactionCount, 2);
assert.equal(res.transactionsSaved, 1);
assert.equal(res.totalVolumeSimplifiedMinor, 30000);

// 7. Pending settlements must NOT alter net balances; confirmed DO alter balances
const pendingSettlement: SettlementRecord = {
  id: 's1', groupId: 'g', fromMemberId: 'A', fromName: 'A', toMemberId: 'B', toName: 'B',
  amountMinor: 20000, currency: 'INR', status: 'pending', note: '', idempotencyKey: 'key_00001',
  createdByUid: 'A', createdAtMs: 0, updatedAtMs: 0,
};
const withPending = simplifyGroupDebts(members, expenses, [pendingSettlement], 'INR');
assert.equal(withPending.totalVolumeSimplifiedMinor, 30000);

const confirmedSettlement: SettlementRecord = { ...pendingSettlement, status: 'confirmed' };
const withConfirmed = simplifyGroupDebts(members, expenses, [confirmedSettlement], 'INR');
assert.equal(withConfirmed.zeroSumVerified, true);
assert.equal(withConfirmed.totalVolumeSimplifiedMinor, 10000);

console.log('All Spreetail financial engine & debt simplification assertions passed.');
