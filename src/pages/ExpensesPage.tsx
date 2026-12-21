import React, { useState, useMemo } from 'react';
import {
  Search,
  Plus,
  Download,
  Pencil,
  Trash2,
  Receipt,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ConfirmDialog, EmptyState, useToast } from '../components/ui/Primitives.tsx';
import { formatMinor } from '../lib/money.ts';
import { exportExpensesCsv } from '../lib/csvExport.ts';
import { deleteExpense } from '../lib/firestoreService.ts';
import type { WorkspaceData } from '../hooks/useWorkspaceData.ts';
import type { ExpenseRecord, SplitMethod, UserProfile } from '../types/domain.ts';

const PAGE_SIZE = 10;

export function ExpensesPage({
  user,
  data,
  onOpenAddExpense,
  onOpenEditExpense,
}: {
  user: UserProfile;
  data: WorkspaceData;
  onOpenAddExpense: (groupId?: string) => void;
  onOpenEditExpense: (expense: ExpenseRecord) => void;
}) {
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [splitFilter, setSplitFilter] = useState<'all' | SplitMethod>('all');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>('date_desc');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ExpenseRecord | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const categories = useMemo(() => {
    const set = new Set<string>();
    data.allExpenses.forEach((e) => set.add(e.category));
    return Array.from(set).sort();
  }, [data.allExpenses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.allExpenses.filter((e) => {
      if (groupFilter !== 'all' && e.groupId !== groupFilter) return false;
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (splitFilter !== 'all' && e.splitMethod !== splitFilter) return false;
      if (q) {
        const grp = data.groupsById.get(e.groupId)?.name.toLowerCase() ?? '';
        const match =
          e.title.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.paidByName.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          grp.includes(q);
        if (!match) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case 'date_asc':
          return a.date.localeCompare(b.date);
        case 'amount_desc':
          return b.amountMinor - a.amountMinor;
        case 'amount_asc':
          return a.amountMinor - b.amountMinor;
        default:
          return b.date !== a.date ? b.date.localeCompare(a.date) : b.createdAtMs - a.createdAtMs;
      }
    });
    return list;
  }, [data.allExpenses, data.groupsById, search, groupFilter, categoryFilter, splitFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const handleConfirmDelete = async () => {
    if (!deleting) return;
    const grp = data.groupsById.get(deleting.groupId);
    if (!grp) return;
    setBusyDelete(true);
    try {
      await deleteExpense({ group: grp, expense: deleting, actor: user });
      notify(`Deleted "${deleting.title}".`, 'success');
      setDeleting(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete expense.', 'error');
    } finally {
      setBusyDelete(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Expenses</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Search, filter, inspect exact minor-unit splits, and export reports.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => {
              exportExpensesCsv(filtered, data.groupsById);
              notify('Exported filtered expenses to CSV.', 'success');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={data.groups.length === 0}
            onClick={() => onOpenAddExpense()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-4 py-2 text-sm font-medium text-white dark:text-[#0B1117] hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Add expense
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search title, payer, group..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] pl-9 pr-3 py-2 text-sm focus:border-[#0F6B4D] focus:outline-none"
          />
        </div>
        <select
          value={groupFilter}
          onChange={(e) => {
            setGroupFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-3 py-2 text-sm focus:border-[#0F6B4D] focus:outline-none"
        >
          <option value="all">All groups</option>
          {data.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-3 py-2 text-sm focus:border-[#0F6B4D] focus:outline-none"
        >
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-3 py-2 text-sm focus:border-[#0F6B4D] focus:outline-none"
        >
          <option value="date_desc">Newest first</option>
          <option value="date_asc">Oldest first</option>
          <option value="amount_desc">Highest amount</option>
          <option value="amount_asc">Lowest amount</option>
        </select>
      </div>

      {/* Split method filter tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/70 w-fit">
        {(['all', 'equal', 'unequal', 'percentage', 'shares'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setSplitFilter(m);
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap capitalize ${
              splitFilter === m
                ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {m === 'all' ? 'All splits' : m}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No matching expenses"
          description={
            data.allExpenses.length === 0
              ? 'Add your first shared expense to populate the ledger.'
              : 'Adjust your search term or filters to view matching expenses.'
          }
          actions={
            data.groups.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenAddExpense()}
                className="rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-4 py-2 text-sm font-semibold text-white dark:text-[#0B1117]"
              >
                Add expense
              </button>
            )
          }
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1117]/40 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Expense</th>
                  <th className="py-3 px-4 hidden md:table-cell">Group</th>
                  <th className="py-3 px-4 hidden sm:table-cell">Paid by</th>
                  <th className="py-3 px-4 hidden lg:table-cell">Split</th>
                  <th className="py-3 px-4 hidden sm:table-cell">Date</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right w-28">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {paged.map((exp) => {
                  const grp = data.groupsById.get(exp.groupId);
                  const canModify =
                    exp.createdByUid === user.uid || Boolean(grp?.adminIds.includes(user.uid));
                  const expanded = expandedId === exp.id;
                  return (
                    <React.Fragment key={exp.id}>
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setExpandedId(expanded ? null : exp.id)}
                            className="flex items-center gap-2 text-left min-w-0"
                          >
                            {expanded ? (
                              <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            )}
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {exp.title}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {exp.category}
                              </p>
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-4 hidden md:table-cell text-slate-600 dark:text-slate-300">
                          {grp?.name ?? '—'}
                        </td>
                        <td className="py-3 px-4 hidden sm:table-cell text-slate-600 dark:text-slate-300">
                          {exp.paidByName}
                        </td>
                        <td className="py-3 px-4 hidden lg:table-cell text-xs text-slate-500 dark:text-slate-400 capitalize">
                          {exp.splitMethod} · {exp.splits.length}
                        </td>
                        <td className="py-3 px-4 hidden sm:table-cell font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {exp.date}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                          {formatMinor(exp.amountMinor, exp.currency)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {canModify ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onOpenEditExpense(exp)}
                                aria-label="Edit expense"
                                className="rounded-md p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleting(exp)}
                                aria-label="Delete expense"
                                className="rounded-md p-1.5 text-slate-400 hover:text-[#C2362B] hover:bg-red-50 dark:hover:bg-red-950/30"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">View</span>
                          )}
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="bg-slate-50/60 dark:bg-[#0B1117]/50">
                          <td colSpan={7} className="px-6 py-4">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400 max-w-md">
                                <p className="font-medium text-slate-800 dark:text-slate-200">
                                  Allocation breakdown ({exp.splitMethod})
                                </p>
                                {exp.description && <p>{exp.description}</p>}
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5 text-xs min-w-[260px]">
                                {exp.splits.map((s) => (
                                  <div
                                    key={s.memberId}
                                    className="flex items-center justify-between gap-4"
                                  >
                                    <span className="text-slate-700 dark:text-slate-300 truncate">
                                      {s.displayName}
                                      {exp.splitMethod === 'percentage' && (
                                        <span className="ml-1 text-slate-400 font-mono">
                                          ({(s.value / 100).toFixed(s.value % 100 === 0 ? 0 : 2)}%)
                                        </span>
                                      )}
                                      {exp.splitMethod === 'shares' && (
                                        <span className="ml-1 text-slate-400 font-mono">
                                          ({s.value} sh)
                                        </span>
                                      )}
                                    </span>
                                    <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                                      {formatMinor(s.amountMinor, exp.currency)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Page {currentPage} of {totalPages} · {filtered.length} expenses
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete expense?"
        message={`Delete "${deleting?.title}"? Group balances and debt simplifications will recalculate immediately.`}
        confirmLabel="Delete"
        destructive
        loading={busyDelete}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
