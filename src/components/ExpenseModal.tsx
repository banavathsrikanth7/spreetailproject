import React, { useState, useEffect, useMemo } from 'react';
import { Check, AlertCircle } from 'lucide-react';
import { Modal, useToast } from './ui/Primitives.tsx';
import { saveExpense } from '../lib/firestoreService.ts';
import {
  calculateExpenseSplits,
  type SplitCalculationResult,
} from '../lib/expenseSplitter.ts';
import {
  formatMinor,
  minorToInputString,
  parseAmountToMinor,
  parsePercentageToBps,
} from '../lib/money.ts';
import type {
  ExpenseCategory,
  ExpenseRecord,
  GroupMemberRecord,
  GroupRecord,
  SplitMethod,
  UserProfile,
} from '../types/domain.ts';

const CATEGORIES: ExpenseCategory[] = [
  'Food & Dining',
  'Accommodation',
  'Transport',
  'Groceries',
  'Utilities',
  'Entertainment',
  'Shopping',
  'Healthcare',
  'Travel',
  'Other',
];

const SPLIT_METHODS: Array<{ id: SplitMethod; label: string }> = [
  { id: 'equal', label: 'Equal' },
  { id: 'unequal', label: 'Exact amounts' },
  { id: 'percentage', label: 'Percentages' },
  { id: 'shares', label: 'Shares' },
];

export function ExpenseModal({
  open,
  onClose,
  user,
  groups,
  membersByGroup,
  defaultGroupId,
  editingExpense,
}: {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  groups: GroupRecord[];
  membersByGroup: Record<string, GroupMemberRecord[]>;
  defaultGroupId?: string;
  editingExpense?: ExpenseRecord | null;
}) {
  const { notify } = useToast();

  const [groupId, setGroupId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Food & Dining');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paidByMemberId, setPaidByMemberId] = useState('');
  const [splitMethod, setSplitMethod] = useState<SplitMethod>('equal');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === groupId) ?? groups[0] ?? null,
    [groups, groupId],
  );
  const members = useMemo(
    () => (activeGroup ? membersByGroup[activeGroup.id] ?? [] : []),
    [activeGroup, membersByGroup],
  );

  // Reset form when opening
  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    if (editingExpense) {
      setGroupId(editingExpense.groupId);
      setTitle(editingExpense.title);
      setDescription(editingExpense.description);
      setAmountInput(minorToInputString(editingExpense.amountMinor, editingExpense.currency));
      setCategory(editingExpense.category);
      setDate(editingExpense.date);
      setPaidByMemberId(editingExpense.paidByMemberId);
      setSplitMethod(editingExpense.splitMethod);
      setSelectedIds(editingExpense.splits.map((s) => s.memberId));
      const vals: Record<string, string> = {};
      for (const s of editingExpense.splits) {
        if (editingExpense.splitMethod === 'unequal') {
          vals[s.memberId] = minorToInputString(s.value, editingExpense.currency);
        } else if (editingExpense.splitMethod === 'percentage') {
          vals[s.memberId] = (s.value / 100).toFixed(s.value % 100 === 0 ? 0 : 2);
        } else if (editingExpense.splitMethod === 'shares') {
          vals[s.memberId] = String(s.value);
        }
      }
      setCustomValues(vals);
    } else {
      const initialGid = defaultGroupId && groups.some((g) => g.id === defaultGroupId)
        ? defaultGroupId
        : groups[0]?.id ?? '';
      setGroupId(initialGid);
      setTitle('');
      setDescription('');
      setAmountInput('');
      setCategory('Food & Dining');
      setDate(new Date().toISOString().slice(0, 10));
      setSplitMethod('equal');
      const mList = initialGid ? membersByGroup[initialGid] ?? [] : [];
      const me = mList.find((m) => m.userId === user.uid) ?? mList[0];
      setPaidByMemberId(me?.memberId ?? '');
      setSelectedIds(mList.map((m) => m.memberId));
      const defaults: Record<string, string> = {};
      mList.forEach((m) => {
        defaults[m.memberId] = '';
      });
      setCustomValues(defaults);
    }
  }, [open, editingExpense, defaultGroupId, groups, membersByGroup, user.uid]);

  // Sync defaults when user switches group inside create modal
  const handleGroupChange = (nextGid: string) => {
    setGroupId(nextGid);
    const mList = membersByGroup[nextGid] ?? [];
    const me = mList.find((m) => m.userId === user.uid) ?? mList[0];
    setPaidByMemberId(me?.memberId ?? '');
    setSelectedIds(mList.map((m) => m.memberId));
    setCustomValues({});
  };

  const toggleMember = (memberId: string) => {
    setSelectedIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId],
    );
  };

  // Seed sensible values when changing split method
  const handleSplitMethodChange = (next: SplitMethod) => {
    setSplitMethod(next);
    const chosen = members.filter((m) => selectedIds.includes(m.memberId));
    if (next === 'shares') {
      const vals: Record<string, string> = {};
      chosen.forEach((m) => {
        vals[m.memberId] = customValues[m.memberId] && /^\d+$/.test(customValues[m.memberId])
          ? customValues[m.memberId]
          : '1';
      });
      setCustomValues(vals);
    } else if (next === 'percentage' && chosen.length > 0) {
      const base = Math.floor(10000 / chosen.length);
      const rem = 10000 % chosen.length;
      const vals: Record<string, string> = {};
      chosen.forEach((m, idx) => {
        const bps = base + (idx < rem ? 1 : 0);
        vals[m.memberId] = (bps / 100).toFixed(bps % 100 === 0 ? 0 : 2);
      });
      setCustomValues(vals);
    } else if (next === 'unequal' && chosen.length > 0) {
      try {
        const total = parseAmountToMinor(amountInput, activeGroup?.currency ?? 'INR');
        if (total > 0) {
          const base = Math.floor(total / chosen.length);
          const rem = total % chosen.length;
          const vals: Record<string, string> = {};
          chosen.forEach((m, idx) => {
            vals[m.memberId] = minorToInputString(
              base + (idx < rem ? 1 : 0),
              activeGroup?.currency ?? 'INR',
            );
          });
          setCustomValues(vals);
        }
      } catch {
        // leave blank until user enters total
      }
    }
  };

  // Live minor-unit calculation preview
  const livePreview = useMemo<{
    result: SplitCalculationResult | null;
    error: string | null;
    totalMinor: number;
  }>(() => {
    if (!activeGroup) return { result: null, error: 'Create a group first.', totalMinor: 0 };
    if (!amountInput.trim()) return { result: null, error: null, totalMinor: 0 };
    let totalMinor = 0;
    try {
      totalMinor = parseAmountToMinor(amountInput, activeGroup.currency);
      if (totalMinor <= 0) {
        return { result: null, error: 'Amount must be greater than zero.', totalMinor: 0 };
      }
    } catch (e) {
      return { result: null, error: e instanceof Error ? e.message : 'Invalid amount.', totalMinor: 0 };
    }

    const chosen = members.filter((m) => selectedIds.includes(m.memberId));
    if (chosen.length === 0) {
      return { result: null, error: 'Select at least one participant.', totalMinor };
    }

    try {
      const inputs = chosen.map((m) => {
        const raw = customValues[m.memberId] ?? '';
        let val = 1;
        if (splitMethod === 'unequal') {
          val = raw.trim() ? parseAmountToMinor(raw, activeGroup.currency) : 0;
        } else if (splitMethod === 'percentage') {
          val = raw.trim() ? parsePercentageToBps(raw) : 0;
        } else if (splitMethod === 'shares') {
          if (!raw.trim() || !/^\d+$/.test(raw.trim())) {
            throw new Error(`Enter whole-number shares for ${m.displayName}.`);
          }
          val = Number.parseInt(raw.trim(), 10);
        }
        return { memberId: m.memberId, displayName: m.displayName, rawValue: val };
      });
      const result = calculateExpenseSplits(totalMinor, splitMethod, inputs);
      return { result, error: null, totalMinor };
    } catch (e) {
      return {
        result: null,
        error: e instanceof Error ? e.message : 'Split validation failed.',
        totalMinor,
      };
    }
  }, [activeGroup, amountInput, members, selectedIds, splitMethod, customValues]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (!activeGroup) return;
    if (!livePreview.result || livePreview.error) {
      setSubmitError(livePreview.error || 'Enter a valid amount and split allocation.');
      return;
    }

    const payer = members.find((m) => m.memberId === paidByMemberId);
    if (!payer) {
      setSubmitError('Select who paid this expense.');
      return;
    }

    setSaving(true);
    try {
      await saveExpense({
        existingExpenseId: editingExpense?.id,
        group: activeGroup,
        actor: user,
        title,
        description,
        amountMinor: livePreview.totalMinor,
        currency: activeGroup.currency,
        category,
        splitMethod,
        paidByMemberId: payer.memberId,
        paidByName: payer.displayName,
        date,
        splits: livePreview.result.splits,
      });
      notify(editingExpense ? 'Expense updated' : `Added "${title.trim()}"`, 'success');
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingExpense ? 'Edit expense' : 'Add shared expense'}
      description="Exact integer minor-unit splitting with automatic remainder allocation."
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Group
            </label>
            <select
              value={groupId}
              disabled={Boolean(editingExpense)}
              onChange={(e) => handleGroupChange(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:border-[#0F6B4D] focus:outline-none"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.currency})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Date
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Expense title
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Dinner at Toit, Airport taxi"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Amount ({activeGroup?.currency ?? 'INR'})
            </label>
            <input
              type="text"
              inputMode="decimal"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Paid by
            </label>
            <select
              value={paidByMemberId}
              onChange={(e) => setPaidByMemberId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
            >
              {members.map((m) => (
                <option key={m.memberId} value={m.memberId}>
                  {m.displayName} {m.userId === user.uid ? '(You)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Split Method Segmented Control */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Split method
            </span>
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
              {SPLIT_METHODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSplitMethodChange(m.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    splitMethod === m.id
                      ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
            {members.map((m) => {
              const checked = selectedIds.includes(m.memberId);
              const splitItem = livePreview.result?.splits.find((s) => s.memberId === m.memberId);
              return (
                <div
                  key={m.memberId}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                >
                  <label className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMember(m.memberId)}
                      className="h-4 w-4 rounded border-slate-300 text-[#0F6B4D] accent-[#0F6B4D]"
                    />
                    <span className="truncate text-slate-800 dark:text-slate-200">
                      {m.displayName}
                      {m.userId === user.uid && (
                        <span className="ml-1 text-xs text-slate-400">(You)</span>
                      )}
                    </span>
                  </label>

                  {checked && splitMethod !== 'equal' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={customValues[m.memberId] ?? ''}
                        onChange={(e) =>
                          setCustomValues((prev) => ({
                            ...prev,
                            [m.memberId]: e.target.value,
                          }))
                        }
                        placeholder={
                          splitMethod === 'percentage'
                            ? '0'
                            : splitMethod === 'shares'
                              ? '1'
                              : '0.00'
                        }
                        className="w-24 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-2 py-1 text-right text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
                      />
                      <span className="w-7 text-xs text-slate-500 dark:text-slate-400">
                        {splitMethod === 'percentage'
                          ? '%'
                          : splitMethod === 'shares'
                            ? 'sh'
                            : activeGroup?.currency}
                      </span>
                    </div>
                  )}

                  <span className="w-24 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                    {checked && splitItem
                      ? formatMinor(splitItem.amountMinor, activeGroup?.currency ?? 'INR')
                      : '—'}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Live conservation status */}
          <div className="mt-2 flex items-center justify-between text-xs">
            {livePreview.error ? (
              <span className="inline-flex items-center gap-1.5 text-[#C2362B] dark:text-[#E86358]">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {livePreview.error}
              </span>
            ) : livePreview.result ? (
              <span className="inline-flex items-center gap-1.5 text-[#0F6B4D] dark:text-[#1FA879]">
                <Check className="h-3.5 w-3.5 shrink-0" />
                Exact sum verified:{' '}
                <span className="font-mono tabular-nums">
                  {formatMinor(livePreview.result.totalAllocatedMinor, activeGroup?.currency ?? 'INR')}
                </span>
                {livePreview.result.remainderMinor > 0 && (
                  <span className="text-slate-500 dark:text-slate-400">
                    · {livePreview.result.remainderMinor} minor unit remainder allocated deterministically
                  </span>
                )}
              </span>
            ) : (
              <span className="text-slate-500 dark:text-slate-400">
                Enter an amount to preview exact allocations.
              </span>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Notes (optional)
          </label>
          <input
            type="text"
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Receipt note, vendor, or context"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
          />
        </div>

        {submitError && (
          <p className="text-xs text-[#C2362B] dark:text-[#E86358] bg-red-50 dark:bg-red-950/40 rounded-lg px-3 py-2">
            {submitError}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || Boolean(livePreview.error) || !livePreview.result}
            className="rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-5 py-2 text-sm font-semibold text-white dark:text-[#0B1117] hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {saving ? 'Saving...' : editingExpense ? 'Update expense' : 'Save expense'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
