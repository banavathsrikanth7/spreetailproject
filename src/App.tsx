import React, { useState, useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase.ts';
import { joinGroupByInviteCode, syncUserProfile } from './lib/firestoreService.ts';
import { useWorkspaceData } from './hooks/useWorkspaceData.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ToastProvider, Modal, useToast } from './components/ui/Primitives.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { AppShell } from './components/AppShell.tsx';
import { GroupModal } from './components/GroupModal.tsx';
import { ExpenseModal } from './components/ExpenseModal.tsx';
import { SettlementModal } from './components/SettlementModal.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { GroupsPage } from './pages/GroupsPage.tsx';
import { ExpensesPage } from './pages/ExpensesPage.tsx';
import { BalancesPage } from './pages/BalancesPage.tsx';
import { SettlementsPage } from './pages/SettlementsPage.tsx';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { MessagesPage } from './pages/MessagesPage.tsx';
import { NotificationsPage } from './pages/NotificationsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import type { DebtEdge } from './lib/debtSimplifier.ts';
import type { ExpenseRecord, GroupRecord, NavRoute, UserProfile } from './types/domain.ts';

function JoinGroupModal({
  open,
  onClose,
  user,
  initialCode = '',
}: {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  initialCode?: string;
}) {
  const { notify } = useToast();
  const [code, setCode] = useState(initialCode);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCode(initialCode.toUpperCase());
      setError(null);
    }
  }, [open, initialCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setJoining(true);
    try {
      const res = await joinGroupByInviteCode({ inviteCode: code, user });
      notify(`Joined "${res.groupName}".`, 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join group.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Join group with invite code"
      description="Enter the 8-character code shared by a group administrator."
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Invite code
          </label>
          <input
            type="text"
            required
            maxLength={24}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="e.g., A7K9M2P4"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm font-mono tracking-wider uppercase focus:border-[#0F6B4D] focus:outline-none"
          />
        </div>
        {error && (
          <p className="text-xs text-[#C2362B] dark:text-[#E86358] bg-red-50 dark:bg-red-950/40 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={joining}
            className="rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-4 py-2 text-sm font-semibold text-white dark:text-[#0B1117] disabled:opacity-60"
          >
            {joining ? 'Joining...' : 'Join group'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function SpreetailWorkspace() {
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('spreetail-theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('spreetail-theme', dark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [dark]);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [route, setRoute] = useState<NavRoute>('dashboard');

  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<GroupRecord | null>(null);
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [pendingInviteCode, setPendingInviteCode] = useState('');

  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const invite = params.get('invite')?.trim().toUpperCase();
    if (invite && /^[A-Z0-9]{6,24}$/.test(invite)) {
      setPendingInviteCode(invite);
      setJoinModalOpen(true);
      params.delete('invite');
      const nextQuery = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`);
    }
  }, [user]);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [defaultExpenseGroupId, setDefaultExpenseGroupId] = useState<string | undefined>(undefined);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);

  const [settlementModalOpen, setSettlementModalOpen] = useState(false);
  const [settlementPrefill, setSettlementPrefill] = useState<{
    groupId: string;
    edge: DebtEdge;
  } | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setAuthReady(true);
        return;
      }
      try {
        const profile = await syncUserProfile({
          uid: fbUser.uid,
          email: fbUser.email ?? '',
          displayName: fbUser.displayName ?? fbUser.email?.split('@')[0] ?? 'User',
          photoURL: fbUser.photoURL ?? '',
        });
        setUser(profile);
      } catch (err) {
        console.error('Failed to sync profile:', err);
        setUser({
          uid: fbUser.uid,
          email: fbUser.email ?? '',
          displayName: fbUser.displayName ?? 'User',
          photoURL: fbUser.photoURL ?? '',
          defaultCurrency: 'INR',
        });
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const data = useWorkspaceData(authReady, user);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1117]">
        <div className="text-center space-y-2">
          <p className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Spreetail
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Loading workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate dark={dark} onToggleTheme={() => setDark((d) => !d)} />;
  }

  const openAddExpense = (groupId?: string) => {
    setEditingExpense(null);
    setDefaultExpenseGroupId(groupId);
    setExpenseModalOpen(true);
  };

  const openEditExpense = (expense: ExpenseRecord) => {
    setEditingExpense(expense);
    setDefaultExpenseGroupId(expense.groupId);
    setExpenseModalOpen(true);
  };

  const openSettleEdge = (groupId: string, edge: DebtEdge) => {
    setSettlementPrefill({ groupId, edge });
    setSettlementModalOpen(true);
  };

  return (
    <AppShell
      user={user}
      activeRoute={route}
      onNavigate={setRoute}
      unreadCount={data.unreadCount}
      dark={dark}
      onToggleTheme={() => setDark((d) => !d)}
      onQuickAddExpense={() => openAddExpense()}
      canAddExpense={data.groups.length > 0}
    >
      {data.error && (
        <div className="mb-6 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-[#C2362B] dark:text-[#E86358]">
          {data.error}
        </div>
      )}

      {route === 'dashboard' && (
        <DashboardPage
          user={user}
          data={data}
          onNavigate={setRoute}
          onOpenCreateGroup={() => {
            setEditingGroup(null);
            setGroupModalOpen(true);
          }}
          onOpenJoinGroup={() => setJoinModalOpen(true)}
          onOpenAddExpense={openAddExpense}
        />
      )}

      {route === 'groups' && (
        <GroupsPage
          user={user}
          data={data}
          onOpenCreateGroup={() => {
            setEditingGroup(null);
            setGroupModalOpen(true);
          }}
          onOpenEditGroup={(grp) => {
            setEditingGroup(grp);
            setGroupModalOpen(true);
          }}
          onOpenJoinGroup={() => setJoinModalOpen(true)}
          onOpenAddExpense={openAddExpense}
        />
      )}

      {route === 'expenses' && (
        <ExpensesPage
          user={user}
          data={data}
          onOpenAddExpense={openAddExpense}
          onOpenEditExpense={openEditExpense}
        />
      )}

      {route === 'balances' && (
        <BalancesPage data={data} onSettleEdge={openSettleEdge} />
      )}

      {route === 'settlements' && (
        <SettlementsPage
          user={user}
          data={data}
          onOpenNewSettlement={() => {
            setSettlementPrefill(null);
            setSettlementModalOpen(true);
          }}
          onSettleSuggested={openSettleEdge}
        />
      )}

      {route === 'analytics' && <AnalyticsPage user={user} data={data} />}
      {route === 'messages' && <MessagesPage user={user} data={data} />}
      {route === 'notifications' && <NotificationsPage data={data} />}
      {route === 'settings' && (
        <SettingsPage
          user={user}
          onProfileUpdated={setUser}
          dark={dark}
          onToggleTheme={() => setDark((d) => !d)}
        />
      )}

      <GroupModal
        open={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        user={user}
        editingGroup={editingGroup}
      />

      <JoinGroupModal
        open={joinModalOpen}
        onClose={() => {
          setJoinModalOpen(false);
          setPendingInviteCode('');
        }}
        user={user}
        initialCode={pendingInviteCode}
      />

      <ExpenseModal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        user={user}
        groups={data.groups}
        membersByGroup={data.membersByGroup}
        defaultGroupId={defaultExpenseGroupId}
        editingExpense={editingExpense}
      />

      <SettlementModal
        open={settlementModalOpen}
        onClose={() => setSettlementModalOpen(false)}
        user={user}
        groups={data.groups}
        membersByGroup={data.membersByGroup}
        prefill={settlementPrefill}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <SpreetailWorkspace />
      </ToastProvider>
    </ErrorBoundary>
  );
}
