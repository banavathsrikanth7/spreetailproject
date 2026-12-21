import { useState } from 'react';
import { ArrowRight, Check, Sun, Moon } from 'lucide-react';
import { AUTH_HERO_IMAGE } from '../lib/assets.ts';
import { signInWithGoogle } from '../lib/firebase.ts';

export function AuthGate({
  dark,
  onToggleTheme,
}: {
  dark: boolean;
  onToggleTheme: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Sign-in was cancelled or failed. Please try again.';
      setError(message.includes('popup-closed') ? 'Sign-in popup was closed before completing.' : message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F8FAFC] dark:bg-[#0B1117]">
      {/* Left editorial panel */}
      <div className="lg:col-span-6 flex flex-col justify-between px-8 py-8 sm:px-14 lg:px-16 lg:py-12">
        <div className="flex items-center justify-between">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            Spreetail
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <div className="my-12 max-w-md">
          <p className="text-xs font-medium text-[#0F6B4D] dark:text-[#1FA879] tracking-wide mb-3">
            Collaborative finance ledger
          </p>
          <h1
            className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.15]"
            style={{ textWrap: 'balance' }}
          >
            Shared expenses, settled without friction.
          </h1>
          <p className="mt-4 text-[15px] text-slate-600 dark:text-slate-400 leading-relaxed">
            Split bills equally, unequally, by percentage, or by shares using exact integer minor-unit arithmetic. Simplify multi-person debts and track every settlement in one audited workspace.
          </p>

          <ul className="mt-8 space-y-3 text-sm text-slate-700 dark:text-slate-300">
            {[
              'Exact integer minor-unit splits with zero rounding drift',
              'Greedy debtor-creditor simplification engine',
              'Idempotent settlements with immutable audit logs',
              'Real-time group chat and spending analytics',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="h-4 w-4 mt-0.5 shrink-0 text-[#0F6B4D] dark:text-[#1FA879]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="mt-10">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={loading}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-6 py-3 text-sm font-semibold text-white dark:text-[#0B1117] hover:opacity-90 transition-opacity disabled:opacity-60"
            >
              <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            {error && (
              <p className="mt-3 text-xs text-[#C2362B] dark:text-[#E86358] leading-relaxed">
                {error}
              </p>
            )}
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-500">
          Spreetail · Secured with Google Authentication &amp; Cloud Firestore
        </p>
      </div>

      {/* Right photographic hero panel */}
      <div className="hidden lg:block lg:col-span-6 relative overflow-hidden bg-slate-900">
        <img
          src={AUTH_HERO_IMAGE}
          alt="Minimalist architectural studio desk representing calm collaborative finance"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
        <div className="absolute bottom-12 left-12 right-12 max-w-lg">
          <div className="border-t border-white/25 pt-5 text-white">
            <p className="font-mono text-xs tabular-nums text-white/80 mb-2">
              Example · 4-member trip
            </p>
            <p className="font-display text-xl font-medium leading-snug">
              Three overlapping balances reduced from 6 pairwise transfers to 3 direct settlements with full zero-sum conservation.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
