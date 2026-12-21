import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Plus,
  Users,
  ArrowRight,
  KeyRound,
  Layers,
  Check,
  X,
} from 'lucide-react';
import { EmptyState, SkeletonRows, useToast } from '../components/ui/Primitives.tsx';
import { formatMinor } from '../lib/money.ts';
import { loadSampleWorkspace, transitionSettlementStatus } from '../lib/firestoreService.ts';
import type { WorkspaceData } from '../hooks/useWorkspaceData.ts';
import type { NavRoute, SettlementRecord, UserProfile } from '../types/domain.ts';

const CHART_COLORS = ['#0F6B4D', '#2D8A6B', '#4A6FA5', '#7C6A9A', '#C27A3A', '#64748B'];

export function DashboardPage({
  user,
  data,
  onNavigate,
  onOpenCreateGroup,
  onOpenJoinGroup,
  onOpenAddExpense,
}: {
  user: UserProfile;
  data: WorkspaceData;
  onNavigate: (route: NavRoute) => void;
  onOpenCreateGroup: () => void;
  onOpenJoinGroup: () => void;
  onOpenAddExpense: (groupId?: string) => void;
}) {
  const { notify } = useToast();
  const [seeding, setSeeding] = useState(false);
  const [busySettlementId, setBusySettlementId] = useState<string | null>(null);

  const primaryCurrency = user.defaultCurrency;

  // Aggregate balances strictly for the signed-in user across all groups in primary currency
  // (plus group count notice if mixed currencies exist)
  const kpis = useMemo(() => {
    let youOweMinor = 0;
    let owedToYouMinor = 0;
    let totalSpentMinor = 0;
    let mixedCurrency = false;

    for (const group of data.groups) {
      if (group.currency !== primaryCurrency) {
        mixedCurrency = true;
        continue;
      }
      const simp = data.simplificationsByGroup[group.id];
      const members = data.membersByGroup[group.id] ?? [];
      const me = members.find((m) => m.userId === user.uid);
      const myBalance = simp?.netBalances.find((b) => b.memberId === (me?.memberId ?? user.uid));
      if (myBalance) {
        if (myBalance.netMinor > 0) owedToYouMinor += myBalance.netMinor;
        if (myBalance.netMinor < 0) youOweMinor += Math.abs(myBalance.netMinor);
      }
      const exps = data.expensesByGroup[group.id] ?? [];
      for (const e of exps) totalSpentMinor += e.amountMinor;
    }

    return {
      youOweMinor,
      owedToYouMinor,
      netMinor: owedToYouMinor - youOweMinor,
      totalSpentMinor,
      mixedCurrency,
    };
  }, [data, primaryCurrency, user.uid]);

  // Monthly spending bar data (strictly from real persisted expenses)
  const monthlyData = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of data.allExpenses) {
      if (e.currency !== primaryCurrency) continue;
      const month = e.date.slice(0, 7); // YYYY-MM
      map.set(month, (map.get(month) ?? 0) + e.amountMinor);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([month, minor]) => {
        const [y, m] = month.split('-');
        const label = new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', {
          month: 'short',
          year: '2-digit',
        });
        return { month: label, amount: Math.round(minor) / 100, minor };
      });
  }, [data.allExpenses, primaryCurrency]);

  // Category-wise breakdown
  const categoryData = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    for (const e of data.allExpenses) {
      if (e.currency !== primaryCurrency) continue;
      map.set(e.category, (map.get(e.category) ?? 0) + e.amountMinor);
      total += e.amountMinor;
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, minor], idx) => ({
        name,
        minor,
        percent: total > 0 ? Math.round((minor * 100) / total) : 0,
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }));
  }, [data.allExpenses, primaryCurrency]);

  const pendingSettlements = useMemo(
    () => data.allSettlements.filter((s) => s.status === 'pending').slice(0, 5),
    [data.allSettlements],
  );

  const recentExpenses = useMemo(() => data.allExpenses.slice(0, 6), [data.allExpenses]);
  const recentActivities = useMemo(() => data.allActivities.slice(0, 6), [data.allActivities]);

  const handleLoadSample = async () => {
    setSeeding(true);
    try {
      await loadSampleWorkspace(user);
      notify('Sample groups and expenses saved to your account.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load sample workspace.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleSettlementAction = async (st: SettlementRecord, nextStatus: 'confirmed' | 'cancelled') => {
    const group = data.groupsById.get(st.groupId);
    if (!group) return;
    setBusySettlementId(st.id);
    try {
      await transitionSettlementStatus({
        group,
        settlement: st,
        actor: user,
        nextStatus,
      });
      notify(`Settlement ${nextStatus}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update settlement.', 'error');
    } finally {
      setBusySettlementId(null);
    }
  };

  if (data.loadingGroups) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] animate-pulse"
            />
          ))}
        </div>
        <SkeletonRows rows={5} />
      </div>
    );
  }

  if (data.groups.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Welcome, {user.displayName.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Create your first group to start splitting expenses and tracking settlements.
          </p>
        </div>

        <EmptyState
          icon={Users}
          title="No groups yet"
          description="Organize trips, apartments, dinners, or office costs. You can also load a sample workspace with realistic expenses saved to your database."
          actions={
            <>
              <button
                type="button"
                onClick={onOpenCreateGroup}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-4 py-2.5 text-sm font-semibold text-white dark:text-[#0B1117] hover:opacity-90 transition-opacity"
              >
                <Plus className="h-4 w-4" />
                Create group
              </button>
              <button
                type="button"
                onClick={onOpenJoinGroup}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <KeyRound className="h-4 w-4" />
                Join with code
              </button>
              <button
                type="button"
                onClick={handleLoadSample}
                disabled={seeding}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
              >
                <Layers className="h-4 w-4" />
                {seeding ? 'Loading sample...' : 'Load sample workspace'}
              </button>
            </>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Financial overview
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {data.groups.length} active {data.groups.length === 1 ? 'group' : 'groups'}
            <span className="mx-1.5" aria-hidden="true">·</span>
            {data.allExpenses.length} expenses
            <span className="mx-1.5" aria-hidden="true">·</span>
            Reporting currency {primaryCurrency}
            {kpis.mixedCurrency && ' (other currencies viewed per group)'}
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenJoinGroup}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Join group
          </button>
          <button
            type="button"
            onClick={() => onOpenAddExpense()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-4 py-2 text-sm font-medium text-white dark:text-[#0B1117] hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Quick expense
          </button>
        </div>
      </div>

      {/* KPI Strip — single hairline surface elevation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820]">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Overall net balance</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              kpis.netMinor > 0
                ? 'text-[#0F6B4D] dark:text-[#1FA879]'
                : kpis.netMinor < 0
                  ? 'text-[#C2362B] dark:text-[#E86358]'
                  : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {formatMinor(kpis.netMinor, primaryCurrency, { signed: true })}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {kpis.netMinor > 0 ? 'You are owed overall' : kpis.netMinor < 0 ? 'You owe overall' : 'All settled'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Others owe you</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#0F6B4D] dark:text-[#1FA879]">
            {formatMinor(kpis.owedToYouMinor, primaryCurrency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Receivable balance</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">You owe</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#C2362B] dark:text-[#E86358]">
            {formatMinor(kpis.youOweMinor, primaryCurrency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Payable balance</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total group spend</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatMinor(kpis.totalSpentMinor, primaryCurrency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Recorded across groups</p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Monthly spending
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aggregated total expenses by month ({primaryCurrency})
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F6B4D] dark:text-[#5BE0B2] hover:underline whitespace-nowrap"
            >
              View analytics <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {monthlyData.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              Add expenses in {primaryCurrency} to plot monthly trends.
            </p>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 12, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip
                    formatter={(val) => [
                      formatMinor(Math.round(Number(val) * 100), primaryCurrency),
                      'Total',
                    ]}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="amount" fill="#0F6B4D" radius={[4, 4, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-6">
          <div className="mb-5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Category breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Share of total recorded spend
            </p>
          </div>
          {categoryData.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              No category totals yet.
            </p>
          ) : (
            <div className="space-y-4">
              {categoryData.map((cat) => (
                <div key={cat.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">{cat.name}</span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatMinor(cat.minor, primaryCurrency)}
                      <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                      {cat.percent}%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${Math.max(cat.percent, 2)}%`, backgroundColor: cat.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Grid: Recent Transactions + Pending Settlements & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent expenses
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="text-xs font-medium text-[#0F6B4D] dark:text-[#5BE0B2] hover:underline whitespace-nowrap"
            >
              View all
            </button>
          </div>
          {recentExpenses.length === 0 ? (
            <p className="px-6 py-10 text-sm text-slate-500 dark:text-slate-400">
              No expenses recorded yet. Click Quick expense to add one.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {recentExpenses.map((exp) => {
                const grpName = data.groupsById.get(exp.groupId)?.name ?? 'Group';
                return (
                  <div
                    key={exp.id}
                    className="flex items-center justify-between gap-4 px-6 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {exp.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                        {grpName}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        Paid by {exp.paidByName}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {exp.splitMethod}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{exp.date}</span>
                      </p>
                    </div>
                    <span className="font-mono text-sm font-medium tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                      {formatMinor(exp.amountMinor, exp.currency)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Pending settlements
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('settlements')}
                className="text-xs font-medium text-[#0F6B4D] dark:text-[#5BE0B2] hover:underline whitespace-nowrap"
              >
                Manage
              </button>
            </div>
            {pendingSettlements.length === 0 ? (
              <p className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
                No pending settlements awaiting confirmation.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {pendingSettlements.map((st) => (
                  <div key={st.id} className="px-6 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-slate-900 dark:text-slate-100 truncate">
                        {st.fromName} <span className="text-slate-400">to</span> {st.toName}
                      </p>
                      <p className="mt-0.5 text-xs font-mono tabular-nums text-[#B4690E] dark:text-[#E6A23C]">
                        {formatMinor(st.amountMinor, st.currency)} · pending
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busySettlementId === st.id}
                        onClick={() => handleSettlementAction(st, 'confirmed')}
                        aria-label="Confirm settlement"
                        className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-[#0F6B4D] dark:text-[#1FA879] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busySettlementId === st.id}
                        onClick={() => handleSettlementAction(st, 'cancelled')}
                        aria-label="Cancel settlement"
                        className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:text-[#C2362B] hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Recent audit trail
              </h2>
            </div>
            {recentActivities.length === 0 ? (
              <p className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
                Financial activity will appear here automatically.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {recentActivities.map((act) => (
                  <div key={act.id} className="px-6 py-3 text-xs">
                    <p className="text-slate-800 dark:text-slate-200 leading-snug">{act.summary}</p>
                    <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                      {act.actorName}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {new Date(act.createdAtMs).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                      })}
                      {act.amountMinor > 0 && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatMinor(act.amountMinor, act.currency)}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
