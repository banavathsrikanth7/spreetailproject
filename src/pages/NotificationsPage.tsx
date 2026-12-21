import { useState } from 'react';
import { Bell, CheckCheck, Check } from 'lucide-react';
import { EmptyState, useToast } from '../components/ui/Primitives.tsx';
import {
  markAllNotificationsRead,
  markNotificationRead,
} from '../lib/firestoreService.ts';
import type { WorkspaceData } from '../hooks/useWorkspaceData.ts';

export function NotificationsPage({ data }: { data: WorkspaceData }) {
  const { notify } = useToast();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [busy, setBusy] = useState(false);

  const items =
    filter === 'unread'
      ? data.notifications.filter((n) => !n.isRead)
      : data.notifications;

  const handleMarkAll = async () => {
    setBusy(true);
    try {
      await markAllNotificationsRead(data.notifications);
      notify('All notifications marked as read.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update notifications.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Notifications</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Updates for shared expenses, settlements, and group invitations.
          </p>
        </div>
        <button
          type="button"
          disabled={busy || data.unreadCount === 0}
          onClick={handleMarkAll}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-3.5 py-2 text-sm font-medium disabled:opacity-50 whitespace-nowrap"
        >
          <CheckCheck className="h-4 w-4" />
          Mark all read
        </button>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/70 w-fit">
        {(['all', 'unread'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
              filter === f
                ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {f === 'unread' ? `Unread (${data.unreadCount})` : 'All'}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={filter === 'unread' ? 'All caught up' : 'No notifications yet'}
          description="Alerts appear automatically when teammates add expenses, confirm settlements, or invite you to groups."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {items.map((n) => (
            <div
              key={n.id}
              className={`px-6 py-4 flex items-start justify-between gap-4 ${
                !n.isRead ? 'bg-emerald-50/40 dark:bg-emerald-950/15' : ''
              }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {n.title}
                  {!n.isRead && (
                    <span className="ml-2 text-xs font-normal text-[#0F6B4D] dark:text-[#5BE0B2]">
                      New
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{n.message}</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">
                  {n.groupName || 'Workspace'}
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {n.type.replace(/_/g, ' ')}
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {new Date(n.createdAtMs).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </p>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => markNotificationRead(n.id)}
                  aria-label="Mark notification as read"
                  className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:text-[#0F6B4D] dark:hover:text-[#1FA879] shrink-0"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
