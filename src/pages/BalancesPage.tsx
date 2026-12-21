import { useState, useMemo } from 'react';
import { ArrowRight, Check, Scale, Handshake, Bell } from 'lucide-react';
import { EmptyState, useToast } from '../components/ui/Primitives.tsx';
import { formatMinor } from '../lib/money.ts';
import { createPaymentReminder } from '../lib/firestoreService.ts';
import type { DebtEdge } from '../lib/debtSimplifier.ts';
import type { WorkspaceData } from '../hooks/useWorkspaceData.ts';

export function BalancesPage({
  data,
  onSettleEdge,
}: {
  data: WorkspaceData;
  onSettleEdge: (groupId: string, edge: DebtEdge) => void;
}) {
  const { notify } = useToast();
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [viewMode, setViewMode] = useState<'simplified' | 'pairwise'>('simplified');
  const [remindingKey, setRemindingKey] = useState<string | null>(null);

  const activeGroupId = useMemo(() => {
    if (selectedGroupId && data.groupsById.has(selectedGroupId)) return selectedGroupId;
    return data.groups[0]?.id ?? '';
  }, [selectedGroupId, data.groupsById, data.groups]);

  const activeGroup = activeGroupId ? data.groupsById.get(activeGroupId) ?? null : null;
  const simp = activeGroup ? data.simplificationsByGroup[activeGroup.id] : null;

  if (!activeGroup || !simp) {
    return (
      <EmptyState
        icon={Scale}
        title="No balances to compute"
        description="Create a group and add shared expenses to view net balances and simplified settlement plans."
      />
    );
  }

  const displayedEdges = viewMode === 'simplified' ? simp.simplifiedTransfers : simp.pairwiseDebts;

  const handleSendReminder = async (edge: DebtEdge) => {
    const members = data.membersByGroup[activeGroup.id] ?? [];
    const debtor = members.find((m) => m.memberId === edge.fromMemberId);
    if (!debtor?.userId) {
      notify(`${edge.fromName} has not joined with a Google account yet — share the group invite link to notify them directly.`, 'info');
      return;
    }
    const key = `${edge.fromMemberId}-${edge.toMemberId}`;
    setRemindingKey(key);
    try {
      await createPaymentReminder({
        recipientUid: debtor.userId,
        group: activeGroup,
        title: `Payment reminder in ${activeGroup.name}`,
        message: `Friendly reminder to settle ${formatMinor(edge.amountMinor, edge.currency)} to ${edge.toName}.`,
      });
      notify(`Reminder sent to ${edge.fromName}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to send reminder.', 'error');
    } finally {
      setRemindingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            Balances &amp; debt simplification
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Exact integer net balances and greedy debtor-creditor transfer optimization.
          </p>
        </div>

        <select
          value={activeGroup.id}
          onChange={(e) => setSelectedGroupId(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-3.5 py-2 text-sm font-medium focus:border-[#0F6B4D] focus:outline-none"
        >
          {data.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} ({g.currency})
            </option>
          ))}
        </select>
      </div>

      {/* Before vs After Algorithm Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820]">
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Pairwise transfers (before)</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums">
            {simp.rawTransactionCount}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Volume {formatMinor(simp.totalVolumeRawMinor, activeGroup.currency)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Simplified transfers (after)</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0F6B4D] dark:text-[#1FA879]">
            {simp.simplifiedTransactionCount}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {simp.transactionsSaved > 0
              ? `${simp.transactionsSaved} fewer ${simp.transactionsSaved === 1 ? 'transfer' : 'transfers'}`
              : 'Already minimal'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Zero-sum invariant</p>
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F6B4D] dark:text-[#1FA879]">
            <Check className="h-4 w-4" />
            {simp.zeroSumVerified ? 'Verified (∑ net = 0)' : 'Check discrepancy'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
            {simp.complexitySummary.timeComplexity} time · {simp.complexitySummary.spaceComplexity} space
          </p>
        </div>
      </div>

      {/* Main split grid: Net Balances table & Transfer plan */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold">Member net positions</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Only confirmed settlements affect net positions.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-5">Member</th>
                  <th className="py-2.5 px-3 text-right">Paid</th>
                  <th className="py-2.5 px-3 text-right">Share</th>
                  <th className="py-2.5 px-5 text-right">Net balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {simp.netBalances.map((b) => (
                  <tr key={b.memberId}>
                    <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100">
                      {b.displayName}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      {formatMinor(b.totalPaidMinor, activeGroup.currency)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      {formatMinor(b.totalShareMinor, activeGroup.currency)}
                    </td>
                    <td
                      className={`py-3 px-5 text-right font-mono text-sm font-semibold tabular-nums ${
                        b.netMinor > 0
                          ? 'text-[#0F6B4D] dark:text-[#1FA879]'
                          : b.netMinor < 0
                            ? 'text-[#C2362B] dark:text-[#E86358]'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatMinor(b.netMinor, activeGroup.currency, { signed: true })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold">Transfer plan</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Compare direct pairwise debts against simplified transfers.
              </p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setViewMode('simplified')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'simplified'
                    ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Simplified ({simp.simplifiedTransactionCount})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('pairwise')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'pairwise'
                    ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Pairwise ({simp.rawTransactionCount})
              </button>
            </div>
          </div>

          {displayedEdges.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              All members in {activeGroup.name} are completely settled up.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 flex-1">
              {displayedEdges.map((edge, idx) => (
                <div
                  key={`${edge.fromMemberId}-${edge.toMemberId}-${idx}`}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2 text-sm min-w-0">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {edge.fromName}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {edge.toName}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMinor(edge.amountMinor, edge.currency)}
                    </span>
                    <button
                      type="button"
                      disabled={remindingKey === `${edge.fromMemberId}-${edge.toMemberId}`}
                      onClick={() => handleSendReminder(edge)}
                      title="Send payment reminder"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
                    >
                      <Bell className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Remind</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSettleEdge(activeGroup.id, edge)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-[#0F6B4D] dark:text-[#5BE0B2] hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors whitespace-nowrap"
                    >
                      <Handshake className="h-3.5 w-3.5" />
                      Settle
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B1117]/40 px-6 py-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Strategy: {simp.complexitySummary.strategy}.
          </div>
        </div>
      </div>
    </div>
  );
}
