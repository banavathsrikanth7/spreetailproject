import React, { useState, useEffect } from 'react';
import { LogOut, RefreshCw, Sun, Moon } from 'lucide-react';
import { useToast } from '../components/ui/Primitives.tsx';
import { updateUserProfile } from '../lib/firestoreService.ts';
import { CURRENCIES, CURRENCY_LIST } from '../lib/money.ts';
import { financeCache } from '../lib/cache.ts';
import { logOut } from '../lib/firebase.ts';
import type { CurrencyCode, UserProfile } from '../types/domain.ts';

export function SettingsPage({
  user,
  onProfileUpdated,
  dark,
  onToggleTheme,
}: {
  user: UserProfile;
  onProfileUpdated: (next: UserProfile) => void;
  dark: boolean;
  onToggleTheme: () => void;
}) {
  const { notify } = useToast();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode>(user.defaultCurrency);
  const [saving, setSaving] = useState(false);
  const [cacheCount, setCacheCount] = useState(() => financeCache.stats().entryCount);

  useEffect(() => {
    setDisplayName(user.displayName);
    setDefaultCurrency(user.defaultCurrency);
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateUserProfile(user.uid, { displayName, defaultCurrency });
      onProfileUpdated({ ...user, displayName: displayName.trim(), defaultCurrency });
      financeCache.clearAll();
      notify('Account preferences saved.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save preferences.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClearCache = () => {
    financeCache.clearAll();
    setCacheCount(0);
    notify('Derived balance cache cleared.', 'info');
  };

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Manage your profile, reporting currency, appearance, and session.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-6 space-y-5"
      >
        <h2 className="font-display text-base font-semibold">Profile &amp; currency</h2>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Display name
          </label>
          <input
            type="text"
            required
            maxLength={100}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm focus:border-[#0F6B4D] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Email address
          </label>
          <input
            type="email"
            disabled
            value={user.email}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 px-3.5 py-2.5 text-sm text-slate-500 cursor-not-allowed"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Default reporting currency
          </label>
          <select
            value={defaultCurrency}
            onChange={(e) => setDefaultCurrency(e.target.value as CurrencyCode)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2.5 text-sm focus:border-[#0F6B4D] focus:outline-none"
          >
            {CURRENCY_LIST.map((code) => (
              <option key={code} value={code}>
                {CURRENCIES[code].symbol} {code} — {CURRENCIES[code].name}
              </option>
            ))}
          </select>
        </div>

        <div className="pt-1 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-5 py-2 text-sm font-semibold text-white dark:text-[#0B1117] hover:opacity-90 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] divide-y divide-slate-200 dark:divide-slate-800">
        <div className="p-6 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Appearance</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Switch between light and dark themes.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {dark ? 'Light mode' : 'Dark mode'}
          </button>
        </div>

        <div className="p-6 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Derived balance cache
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {cacheCount} cached entries. Invalidated automatically on financial changes.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClearCache}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Clear cache
          </button>
        </div>

        <div className="p-6 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Sign out</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              End your current session on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={() => logOut()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 px-3.5 py-2 text-xs font-medium text-[#C2362B] dark:text-[#E86358] hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
