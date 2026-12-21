import React, { useState, useEffect, useMemo } from 'react';
import { Modal, useToast } from './ui/Primitives.tsx';
import { createSettlement, generateId } from '../lib/firestoreService.ts';
import { formatMinor, minorToInputString, parseAmountToMinor } from '../lib/money.ts';
import type { DebtEdge } from '../lib/debtSimplifier.ts';
import type { GroupMemberRecord, GroupRecord, UserProfile } from '../types/domain.ts';

export function SettlementModal({
  open,
  onClose,
  user,
  groups,
  membersByGroup,
  prefill,
}: {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  groups: GroupRecord[];
  membersByGroup: Record<string, GroupMemberRecord[]>;
  prefill?: { groupId: string; edge: DebtEdge } | null;
}) {
  const { notify } = useToast();
  const [groupId, setGroupId] = useState('');
  const [fromMemberId, setFromMemberId] = useState('');
  const [toMemberId, setToMemberId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [status, setStatus] = useState<'confirmed' | 'pending'>('confirmed');
  const [note, setNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === groupId) ?? groups[0] ?? null,
    [groups, groupId],
  );
  const members = useMemo(
    () => (activeGroup ? membersByGroup[activeGroup.id] ?? [] : []),
    [activeGroup, membersByGroup],
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    setIdempotencyKey(generateId('idem'));
    if (prefill) {
      const grp = groups.find((g) => g.id === prefill.groupId);
      setGroupId(prefill.groupId);
      setFromMemberId(prefill.edge.fromMemberId);
      setToMemberId(prefill.edge.toMemberId);
      setAmountInput(minorToInputString(prefill.edge.amountMinor, grp?.currency ?? 'INR'));
      setNote('Simplified debt settlement');
      setStatus('confirmed');
    } else {
      const gid = groups[0]?.id ?? '';
      setGroupId(gid);
      const mList = gid ? membersByGroup[gid] ?? [] : [];
      setFromMemberId(mList[0]?.memberId ?? '');
      setToMemberId(mList[1]?.memberId ?? '');
      setAmountInput('');
      setNote('');
      setStatus('pending');
    }
  }, [open, prefill, groups, membersByGroup]);

  const maxSuggestedMinor = prefill && prefill.groupId === groupId && prefill.edge.fromMemberId === fromMemberId && prefill.edge.toMemberId === toMemberId
    ? prefill.edge.amountMinor
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!activeGroup) return;
    if (fromMemberId === toMemberId) {
      setError('Payer and recipient must be different people.');
      return;
    }

    let amountMinor = 0;
    try {
      amountMinor = parseAmountToMinor(amountInput, activeGroup.currency);
      if (amountMinor <= 0) throw new Error('Settlement amount must be greater than zero.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid amount.');
      return;
    }

    if (maxSuggestedMinor !== null && amountMinor > maxSuggestedMinor) {
      setError(
        `Amount exceeds the outstanding balance of ${formatMinor(maxSuggestedMinor, activeGroup.currency)}. Overpayment is blocked.`,
      );
      return;
    }

    const from = members.find((m) => m.memberId === fromMemberId);
    const to = members.find((m) => m.memberId === toMemberId);
    if (!from || !to) {
      setError('Select valid group participants.');
      return;
    }

    setSaving(true);
    try {
      const res = await createSettlement({
        group: activeGroup,
        actor: user,
        fromMemberId: from.memberId,
        fromName: from.displayName,
        toMemberId: to.memberId,
        toName: to.displayName,
        amountMinor,
        currency: activeGroup.currency,
        status,
        note,
        idempotencyKey,
      });
      if (res.duplicate) {
        notify('Duplicate settlement request prevented by idempotency key.', 'info');
      } else {
        notify(
          status === 'confirmed'
            ? `Recorded settlement of ${formatMinor(amountMinor, activeGroup.currency)}`
            : `Created pending settlement of ${formatMinor(amountMinor, activeGroup.currency)}`,
          'success',
        );
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record settlement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record settlement"
      description="Protected by an idempotency key and terminal state locking once confirmed."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Group
          </label>
          <select
            value={groupId}
            onChange={(e) => {
              const gid = e.target.value;
              setGroupId(gid);
              const list = membersByGroup[gid] ?? [];
              setFromMemberId(list[0]?.memberId ?? '');
              setToMemberId(list[1]?.memberId ?? '');
            }}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.currency})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Paid by (debtor)
            </label>
            <select
              value={fromMemberId}
              onChange={(e) => setFromMemberId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
            >
              {members.map((m) => (
                <option key={m.memberId} value={m.memberId}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Paid to (creditor)
            </label>
            <select
              value={toMemberId}
              onChange={(e) => setToMemberId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
            >
              {members.map((m) => (
                <option key={m.memberId} value={m.memberId}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'confirmed' | 'pending')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
            >
              <option value="confirmed">Confirmed (updates balance now)</option>
              <option value="pending">Pending approval</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Reference note (optional)
          </label>
          <input
            type="text"
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g., UPI ref #42819, bank transfer"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
          />
        </div>

        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          Idempotency key: {idempotencyKey}
        </p>

        {error && (
          <p className="text-xs text-[#C2362B] dark:text-[#E86358] bg-red-50 dark:bg-red-950/40 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-5 py-2 text-sm font-semibold text-white dark:text-[#0B1117] hover:opacity-90 disabled:opacity-60 transition-opacity"
          >
            {saving ? 'Recording...' : 'Record settlement'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
