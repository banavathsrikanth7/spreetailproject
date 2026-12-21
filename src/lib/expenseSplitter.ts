import type { ExpenseSplitItem, SplitMethod } from '../types/domain.ts';

export interface SplitParticipantInput {
  memberId: string;
  displayName: string;
  /**
   * Interpreted based on splitMethod:
   * - equal: ignored
   * - unequal: exact integer minor units
   * - percentage: integer basis points (0..10000 where 10000 = 100.00%)
   * - shares: positive integer share count
   */
  rawValue: number;
}

export interface SplitCalculationResult {
  splits: ExpenseSplitItem[];
  totalAllocatedMinor: number;
  remainderMinor: number;
  invariantValid: boolean;
}

/**
 * Dedicated Expense Calculation Service using pure integer minor-unit arithmetic.
 * Guarantees that sum(splits[i].amountMinor) === totalAmountMinor with deterministic
 * largest-remainder distribution for non-divisible splits.
 */
export function calculateExpenseSplits(
  totalAmountMinor: number,
  method: SplitMethod,
  participants: SplitParticipantInput[],
): SplitCalculationResult {
  if (!Number.isInteger(totalAmountMinor) || totalAmountMinor <= 0) {
    throw new Error('Total expense amount must be a positive integer in minor units.');
  }
  if (participants.length === 0) {
    throw new Error('Select at least one participant to split the expense.');
  }
  if (participants.length > 25) {
    throw new Error('A single expense can include at most 25 participants.');
  }

  const seenIds = new Set<string>();
  for (const p of participants) {
    if (seenIds.has(p.memberId)) {
      throw new Error(`Duplicate participant detected: ${p.displayName}.`);
    }
    seenIds.add(p.memberId);
  }

  if (method === 'equal') {
    const count = participants.length;
    const baseShare = Math.floor(totalAmountMinor / count);
    const remainder = totalAmountMinor % count;

    const splits: ExpenseSplitItem[] = participants.map((p, idx) => ({
      memberId: p.memberId,
      displayName: p.displayName,
      amountMinor: baseShare + (idx < remainder ? 1 : 0),
      value: 1,
    }));

    return finalizeResult(splits, totalAmountMinor, remainder);
  }

  if (method === 'unequal') {
    let sum = 0;
    const splits: ExpenseSplitItem[] = participants.map((p) => {
      if (!Number.isInteger(p.rawValue) || p.rawValue < 0) {
        throw new Error(`Invalid allocation for ${p.displayName}. Must be a non-negative amount.`);
      }
      sum += p.rawValue;
      return {
        memberId: p.memberId,
        displayName: p.displayName,
        amountMinor: p.rawValue,
        value: p.rawValue,
      };
    });

    if (sum !== totalAmountMinor) {
      const diff = totalAmountMinor - sum;
      throw new Error(
        diff > 0
          ? `Allocations are short by ${diff} minor units. Exact sum must match the total.`
          : `Allocations exceed total by ${Math.abs(diff)} minor units. Exact sum must match the total.`,
      );
    }

    return finalizeResult(splits, totalAmountMinor, 0);
  }

  if (method === 'percentage') {
    let totalBps = 0;
    for (const p of participants) {
      if (!Number.isInteger(p.rawValue) || p.rawValue < 0 || p.rawValue > 10000) {
        throw new Error(`Invalid percentage for ${p.displayName}. Must be between 0% and 100%.`);
      }
      totalBps += p.rawValue;
    }
    if (totalBps !== 10000) {
      throw new Error(`Percentages must sum to exactly 100.00% (currently ${(totalBps / 100).toFixed(2)}%).`);
    }

    // Use BigInt multiplication for overflow-free exact floor + remainder distribution
    const totalBig = BigInt(totalAmountMinor);
    const denom = BigInt(10000);
    const interim = participants.map((p, idx) => {
      const numerator = totalBig * BigInt(p.rawValue);
      const floored = Number(numerator / denom);
      const rem = Number(numerator % denom);
      return { p, idx, floored, rem };
    });

    const allocatedBase = interim.reduce((acc, item) => acc + item.floored, 0);
    const leftover = totalAmountMinor - allocatedBase;

    // Largest-remainder method, tie-broken deterministically by participant index
    const ranked = [...interim].sort((a, b) => (b.rem !== a.rem ? b.rem - a.rem : a.idx - b.idx));
    for (let i = 0; i < leftover; i++) {
      ranked[i % ranked.length].floored += 1;
    }

    const splits: ExpenseSplitItem[] = interim.map((item) => ({
      memberId: item.p.memberId,
      displayName: item.p.displayName,
      amountMinor: item.floored,
      value: item.p.rawValue,
    }));

    return finalizeResult(splits, totalAmountMinor, leftover);
  }

  // method === 'shares'
  let totalShares = 0;
  for (const p of participants) {
    if (!Number.isInteger(p.rawValue) || p.rawValue < 0) {
      throw new Error(`Shares for ${p.displayName} must be a non-negative integer.`);
    }
    totalShares += p.rawValue;
  }
  if (totalShares <= 0) {
    throw new Error('Total shares must be greater than zero.');
  }

  const totalBig = BigInt(totalAmountMinor);
  const denom = BigInt(totalShares);
  const interim = participants.map((p, idx) => {
    const numerator = totalBig * BigInt(p.rawValue);
    const floored = Number(numerator / denom);
    const rem = Number(numerator % denom);
    return { p, idx, floored, rem };
  });

  const allocatedBase = interim.reduce((acc, item) => acc + item.floored, 0);
  const leftover = totalAmountMinor - allocatedBase;

  const ranked = [...interim].sort((a, b) => (b.rem !== a.rem ? b.rem - a.rem : a.idx - b.idx));
  for (let i = 0; i < leftover; i++) {
    ranked[i % ranked.length].floored += 1;
  }

  const splits: ExpenseSplitItem[] = interim.map((item) => ({
    memberId: item.p.memberId,
    displayName: item.p.displayName,
    amountMinor: item.floored,
    value: item.p.rawValue,
  }));

  return finalizeResult(splits, totalAmountMinor, leftover);
}

function finalizeResult(
  splits: ExpenseSplitItem[],
  expectedTotal: number,
  remainderMinor: number,
): SplitCalculationResult {
  const totalAllocatedMinor = splits.reduce((acc, s) => acc + s.amountMinor, 0);
  const invariantValid = totalAllocatedMinor === expectedTotal;
  if (!invariantValid) {
    throw new Error('Split conservation invariant failed: sum does not equal total amount.');
  }
  return { splits, totalAllocatedMinor, remainderMinor, invariantValid };
}
