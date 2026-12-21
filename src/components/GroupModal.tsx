import React, { useState, useEffect } from 'react';
import { Modal, useToast } from './ui/Primitives.tsx';
import { createGroup, updateGroup } from '../lib/firestoreService.ts';
import { CURRENCY_LIST, CURRENCIES } from '../lib/money.ts';
import { defaultCoverForGroupType, GROUP_COVER_IMAGES } from '../lib/assets.ts';
import type { CoverKey, CurrencyCode, GroupRecord, GroupType, UserProfile } from '../types/domain.ts';

const GROUP_TYPES: GroupType[] = ['Trip', 'Home', 'Family', 'Friends', 'Couple', 'Office', 'Custom'];

export function GroupModal({
  open,
  onClose,
  user,
  editingGroup,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  editingGroup?: GroupRecord | null;
  onSaved?: (groupId: string) => void;
}) {
  const { notify } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<GroupType>('Trip');
  const [currency, setCurrency] = useState<CurrencyCode>(user.defaultCurrency);
  const [coverKey, setCoverKey] = useState<CoverKey>('trip');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingGroup) {
      setName(editingGroup.name);
      setDescription(editingGroup.description);
      setType(editingGroup.type);
      setCurrency(editingGroup.currency);
      setCoverKey(editingGroup.coverKey);
    } else {
      setName('');
      setDescription('');
      setType('Trip');
      setCurrency(user.defaultCurrency);
      setCoverKey('trip');
    }
  }, [open, editingGroup, user.defaultCurrency]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (editingGroup) {
        await updateGroup(editingGroup.id, {
          name,
          description,
          type,
          currency,
          coverKey,
          archived: editingGroup.archived,
        });
        notify(`Updated "${name.trim()}"`, 'success');
        onSaved?.(editingGroup.id);
      } else {
        const groupId = await createGroup({
          owner: user,
          name,
          description,
          type,
          currency,
          coverKey,
        });
        notify(`Created group "${name.trim()}"`, 'success');
        onSaved?.(groupId);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save group.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingGroup ? 'Edit group settings' : 'Create new group'}
      description="Organize shared expenses, members, and settlements."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Group name
          </label>
          <input
            type="text"
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Goa Weekend, Flat 4B"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] dark:focus:border-[#1FA879] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Description (optional)
          </label>
          <textarea
            rows={2}
            maxLength={400}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What shared expenses belong in this group?"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] dark:focus:border-[#1FA879] focus:outline-none resize-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Group type
            </label>
            <select
              value={type}
              onChange={(e) => {
                const next = e.target.value as GroupType;
                setType(next);
                if (!editingGroup) setCoverKey(defaultCoverForGroupType(next));
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
            >
              {GROUP_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Currency
            </label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#0F6B4D] focus:outline-none"
            >
              {CURRENCY_LIST.map((code) => (
                <option key={code} value={code}>
                  {CURRENCIES[code].symbol} {code} — {CURRENCIES[code].name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
            Cover theme
          </span>
          <div className="grid grid-cols-4 gap-2.5">
            {(['trip', 'home', 'friends', 'none'] as CoverKey[]).map((key) => {
              const active = coverKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCoverKey(key)}
                  className={`relative h-14 rounded-lg overflow-hidden border transition-all ${
                    active
                      ? 'border-[#0F6B4D] ring-2 ring-[#0F6B4D]/30 dark:border-[#1FA879]'
                      : 'border-slate-200 dark:border-slate-700 opacity-80 hover:opacity-100'
                  }`}
                >
                  {key === 'none' ? (
                    <div className="h-full w-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs font-medium text-slate-600 dark:text-slate-300">
                      Minimal
                    </div>
                  ) : (
                    <img
                      src={GROUP_COVER_IMAGES[key]}
                      alt={`${key} cover`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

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
            {saving ? 'Saving...' : editingGroup ? 'Save changes' : 'Create group'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
