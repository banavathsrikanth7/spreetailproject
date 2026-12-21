import type {
  CurrencyCode,
  ExpenseRecord,
  GroupMemberRecord,
  SettlementRecord,
} from '../types/domain.ts';

export interface MemberNetBalance {
  memberId: string;
  displayName: string;
  userId: string;
  totalPaidMinor: number;
  totalShareMinor: number;
  settlementsSentMinor: number;
  settlementsReceivedMinor: number;
  /** Positive = member is owed money (creditor); Negative = member owes money (debtor). */
  netMinor: number;
}

export interface DebtEdge {
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  amountMinor: number;
  currency: CurrencyCode;
}

export interface DebtSimplificationResult {
  currency: CurrencyCode;
  netBalances: MemberNetBalance[];
  pairwiseDebts: DebtEdge[];
  simplifiedTransfers: DebtEdge[];
  rawTransactionCount: number;
  simplifiedTransactionCount: number;
  transactionsSaved: number;
  totalVolumeRawMinor: number;
  totalVolumeSimplifiedMinor: number;
  zeroSumVerified: boolean;
  complexitySummary: {
    timeComplexity: string;
    spaceComplexity: string;
    strategy: string;
  };
}

/**
 * Computes exact net balances for a group in integer minor units from persisted expenses
 * and CONFIRMED settlements only (pending/cancelled settlements never alter balances).
 */
export function computeGroupNetBalances(
  members: GroupMemberRecord[],
  expenses: ExpenseRecord[],
  settlements: SettlementRecord[],
): MemberNetBalance[] {
  const map = new Map<string, MemberNetBalance>();

  for (const m of members) {
    map.set(m.memberId, {
      memberId: m.memberId,
      displayName: m.displayName,
      userId: m.userId,
      totalPaidMinor: 0,
      totalShareMinor: 0,
      settlementsSentMinor: 0,
      settlementsReceivedMinor: 0,
      netMinor: 0,
    });
  }

  const ensureEntry = (memberId: string, fallbackName: string): MemberNetBalance => {
    let existing = map.get(memberId);
    if (!existing) {
      existing = {
        memberId,
        displayName: fallbackName,
        userId: '',
        totalPaidMinor: 0,
        totalShareMinor: 0,
        settlementsSentMinor: 0,
        settlementsReceivedMinor: 0,
        netMinor: 0,
      };
      map.set(memberId, existing);
    }
    return existing;
  };

  for (const exp of expenses) {
    const payer = ensureEntry(exp.paidByMemberId, exp.paidByName);
    payer.totalPaidMinor += exp.amountMinor;
    payer.netMinor += exp.amountMinor;

    for (const s of exp.splits) {
      const participant = ensureEntry(s.memberId, s.displayName);
      participant.totalShareMinor += s.amountMinor;
      participant.netMinor -= s.amountMinor;
    }
  }

  for (const st of settlements) {
    if (st.status !== 'confirmed') continue;
    const sender = ensureEntry(st.fromMemberId, st.fromName);
    const receiver = ensureEntry(st.toMemberId, st.toName);
    sender.settlementsSentMinor += st.amountMinor;
    sender.netMinor += st.amountMinor;
    receiver.settlementsReceivedMinor += st.amountMinor;
    receiver.netMinor -= st.amountMinor;
  }

  return Array.from(map.values()).sort((a, b) => b.netMinor - a.netMinor);
}

/**
 * Computes netted pairwise debts directly from expense splits and confirmed settlements
 * (before applying multi-party debt simplification).
 */
export function computePairwiseDebts(
  members: GroupMemberRecord[],
  expenses: ExpenseRecord[],
  settlements: SettlementRecord[],
  currency: CurrencyCode,
): DebtEdge[] {
  const nameMap = new Map<string, string>();
  members.forEach((m) => nameMap.set(m.memberId, m.displayName));

  // Directed ledger: key = "from|to" with net owed from -> to
  const ledger = new Map<string, number>();

  const addDebt = (from: string, fromName: string, to: string, toName: string, amount: number) => {
    if (from === to || amount <= 0) return;
    if (!nameMap.has(from)) nameMap.set(from, fromName);
    if (!nameMap.has(to)) nameMap.set(to, toName);

    const [a, b] = from < to ? [from, to] : [to, from];
    const key = `${a}|${b}`;
    const prev = ledger.get(key) ?? 0;
    const delta = from === a ? amount : -amount;
    ledger.set(key, prev + delta);
  };

  for (const exp of expenses) {
    for (const s of exp.splits) {
      if (s.memberId !== exp.paidByMemberId) {
        addDebt(s.memberId, s.displayName, exp.paidByMemberId, exp.paidByName, s.amountMinor);
      }
    }
  }

  for (const st of settlements) {
    if (st.status !== 'confirmed') continue;
    // Paying a settlement reduces debt from -> to (equivalent to reverse debt to -> from)
    addDebt(st.toMemberId, st.toName, st.fromMemberId, st.fromName, st.amountMinor);
  }

  const edges: DebtEdge[] = [];
  ledger.forEach((net, key) => {
    if (net === 0) return;
    const [a, b] = key.split('|');
    if (net > 0) {
      edges.push({
        fromMemberId: a,
        fromName: nameMap.get(a) ?? a,
        toMemberId: b,
        toName: nameMap.get(b) ?? b,
        amountMinor: net,
        currency,
      });
    } else {
      edges.push({
        fromMemberId: b,
        fromName: nameMap.get(b) ?? b,
        toMemberId: a,
        toName: nameMap.get(a) ?? a,
        amountMinor: Math.abs(net),
        currency,
      });
    }
  });

  return edges.sort((a, b) => b.amountMinor - a.amountMinor);
}

/**
 * Intelligent Debt Simplification Engine (Greedy Largest-Debtor / Largest-Creditor Matching).
 *
 * Complexity:
 * - Time: O(N log N + T) where N is members with non-zero balances and T <= N - 1 transfers
 * - Space: O(N)
 *
 * Note: This greedy strategy is fast, deterministic, and guarantees at most N - 1 transfers
 * while strictly conserving total monetary value (zero-sum invariant). It does NOT claim
 * global NP-hard minimum-edge optimality across arbitrary subset-sum decompositions.
 */
export function simplifyGroupDebts(
  members: GroupMemberRecord[],
  expenses: ExpenseRecord[],
  settlements: SettlementRecord[],
  currency: CurrencyCode,
): DebtSimplificationResult {
  const netBalances = computeGroupNetBalances(members, expenses, settlements);
  const pairwiseDebts = computePairwiseDebts(members, expenses, settlements, currency);

  const sumNet = netBalances.reduce((acc, b) => acc + b.netMinor, 0);
  const zeroSumVerified = sumNet === 0;

  const debtors: Array<{ memberId: string; name: string; remaining: number }> = [];
  const creditors: Array<{ memberId: string; name: string; remaining: number }> = [];

  for (const b of netBalances) {
    if (b.netMinor < 0) {
      debtors.push({ memberId: b.memberId, name: b.displayName, remaining: Math.abs(b.netMinor) });
    } else if (b.netMinor > 0) {
      creditors.push({ memberId: b.memberId, name: b.displayName, remaining: b.netMinor });
    }
  }

  // Deterministic descending sort (tie-break by memberId)
  const sortDesc = (
    a: { memberId: string; remaining: number },
    b: { memberId: string; remaining: number },
  ) => (b.remaining !== a.remaining ? b.remaining - a.remaining : a.memberId.localeCompare(b.memberId));

  debtors.sort(sortDesc);
  creditors.sort(sortDesc);

  const simplifiedTransfers: DebtEdge[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const settleAmount = Math.min(d.remaining, c.remaining);

    if (settleAmount > 0) {
      simplifiedTransfers.push({
        fromMemberId: d.memberId,
        fromName: d.name,
        toMemberId: c.memberId,
        toName: c.name,
        amountMinor: settleAmount,
        currency,
      });
    }

    d.remaining -= settleAmount;
    c.remaining -= settleAmount;

    if (d.remaining === 0) i += 1;
    if (c.remaining === 0) j += 1;
  }

  const totalVolumeRawMinor = pairwiseDebts.reduce((acc, e) => acc + e.amountMinor, 0);
  const totalVolumeSimplifiedMinor = simplifiedTransfers.reduce((acc, e) => acc + e.amountMinor, 0);

  return {
    currency,
    netBalances,
    pairwiseDebts,
    simplifiedTransfers,
    rawTransactionCount: pairwiseDebts.length,
    simplifiedTransactionCount: simplifiedTransfers.length,
    transactionsSaved: Math.max(0, pairwiseDebts.length - simplifiedTransfers.length),
    totalVolumeRawMinor,
    totalVolumeSimplifiedMinor,
    zeroSumVerified,
    complexitySummary: {
      timeComplexity: 'O(N log N)',
      spaceComplexity: 'O(N)',
      strategy: 'Greedy two-pointer debtor/creditor matching (≤ N − 1 transfers; does not claim NP-hard global minimum)',
    },
  };
}
