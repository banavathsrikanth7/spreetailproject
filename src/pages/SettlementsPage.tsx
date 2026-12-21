import { useState, useMemo } from 'react';
import {
  Handshake,
  Plus,
  Download,
  Check,
  X,
  ArrowRight,
} from 'lucide-react';
import { EmptyState, useToast } from '../components/ui/Primitives.tsx';
import { formatMinor } from '../lib/money.ts';
import { exportSettlementsCsv } from '../lib/csvExport.ts';
import { transitionSettlementStatus } from '../lib/firestoreService.ts';
import type { DebtEdge } from '../lib/debtSimplifier.ts';
import type { WorkspaceData } from '../hooks/useWorkspaceData.ts';
import type { SettlementRecord, SettlementStatus, UserProfile } from '../types/domain.ts';

export function SettlementsPage({
  user,
  data,
  onOpenNewSettlement,
  onSettleSuggested,
}: {
  user: UserProfile;
  data: WorkspaceData;
  onOpenNewSettlement: () => void;
  onSettleSuggested: (groupId: string, edge: DebtEdge) => void;
}) {
  const { notify } = useToast();
  const [statusFilter, setStatusFilter] = useState<'all' | SettlementStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const suggestions = useMemo(() => {
    const items: Array<{ groupId: string; groupName: string; edge: DebtEdge }> = [];
    for (const g of data.groups) {
      const simp = data.simplificationsByGroup[g.id];
      if (!simp) continue;
      for (const edge of simp.simplifiedTransfers) {
        items.push({ groupId: g.id, groupName: g.name, edge });
      }
    }
    return items;
  }, [data.groups, data.simplificationsByGroup]);

  const filtered = useMemo(
    () =>
      data.allSettlements.filter((s) => (statusFilter === 'all' ? true : s.status === statusFilter)),
    [data.allSettlements, statusFilter],
  );

  const handleTransition = async (st: SettlementRecord, nextStatus: 'confirmed' | 'cancelled') => {
    const group = data.groupsById.get(st.groupId);
    if (!group) return;
    setBusyId(st.id);
    try {
      await transitionSettlementStatus({
        group,
        settlement: st,
        actor: user,
        nextStatus,
      });
      notify(
        nextStatus === 'confirmed'
          ? 'Settlement confirmed and locked in the ledger.'
          : 'Settlement cancelled.',
        'success',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Settlements</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Idempotent settlement recording with immutable terminal states.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => {
              exportSettlementsCsv(filtered, data.groupsById);
              notify('Exported settlement history to CSV.', 'success');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={data.groups.length === 0}
            onClick={onOpenNewSettlement}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-4 py-2 text-sm font-medium text-white dark:text-[#0B1117] hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Record settlement
          </button>
        </div>
      </div>

      {/* Suggested Simplified Transfers */}
      {suggestions.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold">Suggested settlements</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generated from the simplified debt engine across all active groups.
            </p>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {suggestions.map((item, i) => (
              <div
                key={`${item.groupId}-${item.edge.fromMemberId}-${item.edge.toMemberId}-${i}`}
                className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                    <span>{item.edge.fromName}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    <span>{item.edge.toName}</span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{item.groupName}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-sm font-semibold tabular-nums">
                    {formatMinor(item.edge.amountMinor, item.edge.currency)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSettleSuggested(item.groupId, item.edge)}
                    className="rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-3 py-1.5 text-xs font-semibold text-white dark:text-[#0B1117] hover:opacity-90 whitespace-nowrap"
                  >
                    Settle now
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Settlement History */}
      <section className="space-y-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/70 w-fit">
          {(['all', 'pending', 'confirmed', 'cancelled'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Handshake}
            title="No settlements recorded"
            description="Record payments made between group members to clear balances with a permanent audit record."
          />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1117]/40 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5">Transfer</th>
                    <th className="py-3 px-4 hidden md:table-cell">Group</th>
                    <th className="py-3 px-4 hidden sm:table-cell">Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-5 text-right w-28">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filtered.map((st) => {
                    const grpName = data.groupsById.get(st.groupId)?.name ?? '—';
                    const statusColor =
                      st.status === 'confirmed'
                        ? 'text-[#0F6B4D] dark:text-[#1FA879]'
                        : st.status === 'pending'
                          ? 'text-[#B4690E] dark:text-[#E6A23C]'
                          : 'text-slate-500 dark:text-slate-400';
                    return (
                      <tr key={st.id}>
                        <td className="py-3.5 px-5">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {st.fromName} <span className="text-slate-400">to</span> {st.toName}
                          </p>
                          {st.note && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                              {st.note}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 hidden md:table-cell text-slate-600 dark:text-slate-300">
                          {grpName}
                        </td>
                        <td className="py-3.5 px-4 hidden sm:table-cell font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {new Date(st.createdAtMs).toISOString().slice(0, 10)}
                        </td>
                        <td className={`py-3.5 px-4 text-xs font-medium capitalize ${statusColor}`}>
                          {st.status}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-medium tabular-nums">
                          {formatMinor(st.amountMinor, st.currency)}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          {st.status === 'pending' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === st.id}
                                onClick={() => handleTransition(st, 'confirmed')}
                                aria-label="Confirm settlement"
                                className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-[#0F6B4D] dark:text-[#1FA879] hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={busyId === st.id}
                                onClick={() => handleTransition(st, 'cancelled')}
                                aria-label="Cancel settlement"
                                className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:text-[#C2362B] hover:bg-red-50 dark:hover:bg-red-950/30"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Locked</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
