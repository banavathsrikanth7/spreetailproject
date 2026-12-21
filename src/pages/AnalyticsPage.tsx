import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { BarChart3, Download } from 'lucide-react';
import { EmptyState, useToast } from '../components/ui/Primitives.tsx';
import { CURRENCY_LIST, formatMinor } from '../lib/money.ts';
import { exportExpensesCsv } from '../lib/csvExport.ts';
import type { WorkspaceData } from '../hooks/useWorkspaceData.ts';
import type { CurrencyCode, UserProfile } from '../types/domain.ts';

const COLORS = ['#0F6B4D', '#2D8A6B', '#4A6FA5', '#7C6A9A', '#C27A3A', '#64748B', '#0E7490'];

export function AnalyticsPage({
  user,
  data,
}: {
  user: UserProfile;
  data: WorkspaceData;
}) {
  const { notify } = useToast();
  const [currency, setCurrency] = useState<CurrencyCode>(user.defaultCurrency);

  const expenses = useMemo(
    () => data.allExpenses.filter((e) => e.currency === currency),
    [data.allExpenses, currency],
  );
  const settlements = useMemo(
    () => data.allSettlements.filter((s) => s.currency === currency),
    [data.allSettlements, currency],
  );

  const metrics = useMemo(() => {
    const totalExpenseMinor = expenses.reduce((acc, e) => acc + e.amountMinor, 0);
    const confirmedSettlementMinor = settlements
      .filter((s) => s.status === 'confirmed')
      .reduce((acc, s) => acc + s.amountMinor, 0);
    const pendingSettlementMinor = settlements
      .filter((s) => s.status === 'pending')
      .reduce((acc, s) => acc + s.amountMinor, 0);
    const avgExpenseMinor = expenses.length > 0 ? Math.round(totalExpenseMinor / expenses.length) : 0;

    return {
      totalExpenseMinor,
      confirmedSettlementMinor,
      pendingSettlementMinor,
      avgExpenseMinor,
    };
  }, [expenses, settlements]);

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      map.set(e.category, (map.get(e.category) ?? 0) + e.amountMinor);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, minor]) => ({ name, minor, value: minor / 100 }));
  }, [expenses]);

  const byGroup = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      const name = data.groupsById.get(e.groupId)?.name ?? e.groupId;
      map.set(name, (map.get(name) ?? 0) + e.amountMinor);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, minor]) => ({ name, minor, amount: minor / 100 }));
  }, [expenses, data.groupsById]);

  const weeklyData = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      const d = new Date(`${e.date}T00:00:00Z`);
      if (Number.isNaN(d.getTime())) continue;
      const day = d.getUTCDay();
      const monday = new Date(d);
      monday.setUTCDate(d.getUTCDate() - ((day + 6) % 7));
      const key = monday.toISOString().slice(0, 10);
      map.set(key, (map.get(key) ?? 0) + e.amountMinor);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-8)
      .map(([week, minor]) => ({
        week: new Date(`${week}T00:00:00Z`).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        }),
        amount: minor / 100,
        minor,
      }));
  }, [expenses]);

  const byPayer = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      map.set(e.paidByName, (map.get(e.paidByName) ?? 0) + e.amountMinor);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [expenses]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Analytics</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Category, group, and payer aggregations computed directly from your ledger.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-3 py-2 text-sm focus:border-[#0F6B4D] focus:outline-none"
          >
            {CURRENCY_LIST.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={expenses.length === 0}
            onClick={() => {
              exportExpensesCsv(expenses, data.groupsById);
              notify(`Exported ${currency} analytics report.`, 'success');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-3.5 py-2 text-sm font-medium disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Export report
          </button>
        </div>
      </div>

      {expenses.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title={`No ${currency} expense data`}
          description="Record shared expenses in this currency to unlock category, group, and contribution analytics."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820]">
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total expenses</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums">
                {formatMinor(metrics.totalExpenseMinor, currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {expenses.length} entries
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Average expense</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums">
                {formatMinor(metrics.avgExpenseMinor, currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Per transaction</p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Confirmed settlements</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0F6B4D] dark:text-[#1FA879]">
                {formatMinor(metrics.confirmedSettlementMinor, currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Locked &amp; cleared</p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Pending settlements</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#B4690E] dark:text-[#E6A23C]">
                {formatMinor(metrics.pendingSettlementMinor, currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Awaiting confirmation</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-6">
              <h2 className="font-display text-base font-semibold mb-4">Spending by group</h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byGroup} layout="vertical" margin={{ left: 16, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={110}
                      tick={{ fontSize: 12, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val) => [
                        formatMinor(Math.round(Number(val) * 100), currency),
                        'Spend',
                      ]}
                    />
                    <Bar dataKey="amount" fill="#0F6B4D" radius={[0, 4, 4, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-6">
              <h2 className="font-display text-base font-semibold mb-4">Category distribution</h2>
              <div className="h-64 w-full grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={byCategory}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {byCategory.map((entry, idx) => (
                        <Cell key={entry.name} fill={COLORS[idx % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => formatMinor(Math.round(Number(val) * 100), currency)}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="space-y-2 text-xs overflow-y-auto max-h-56">
                  {byCategory.map((entry, idx) => (
                    <div key={entry.name} className="flex items-center justify-between gap-2">
                      <span className="truncate text-slate-700 dark:text-slate-300 flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                        />
                        <span className="truncate">{entry.name}</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                        {formatMinor(entry.minor, currency, { compact: true })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-6">
            <h2 className="font-display text-base font-semibold mb-1">Weekly spending trend</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Recent 8 weeks aggregated by week start date ({currency}).
            </p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={54} />
                  <Tooltip
                    formatter={(val) => [
                      formatMinor(Math.round(Number(val) * 100), currency),
                      'Weekly spend',
                    ]}
                  />
                  <Bar dataKey="amount" fill="#2D8A6B" radius={[4, 4, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Paid-by leaderboard</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total upfront expense payments by member.
              </p>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {byPayer.map(([name, minor]) => (
                <div key={name} className="px-6 py-3 flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{name}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {formatMinor(minor, currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
