import React, { useState, useMemo } from 'react';
import {
  Plus,
  Copy,
  UserPlus,
  Trash2,
  Shield,
  LogOut,
  Pencil,
  KeyRound,
  Users,
  ArrowLeft,
} from 'lucide-react';
import {
  EmptyState,
  Modal,
  ConfirmDialog,
  useToast,
} from '../components/ui/Primitives.tsx';
import { GROUP_COVER_IMAGES, getInitials } from '../lib/assets.ts';
import { formatMinor } from '../lib/money.ts';
import {
  addGroupMember,
  deleteGroup,
  leaveGroup,
  removeGroupMember,
  toggleMemberAdminRole,
} from '../lib/firestoreService.ts';
import type { WorkspaceData } from '../hooks/useWorkspaceData.ts';
import type { GroupMemberRecord, GroupRecord, UserProfile } from '../types/domain.ts';

export function GroupsPage({
  user,
  data,
  onOpenCreateGroup,
  onOpenEditGroup,
  onOpenJoinGroup,
  onOpenAddExpense,
}: {
  user: UserProfile;
  data: WorkspaceData;
  onOpenCreateGroup: () => void;
  onOpenEditGroup: (group: GroupRecord) => void;
  onOpenJoinGroup: () => void;
  onOpenAddExpense: (groupId: string) => void;
}) {
  const { notify } = useToast();
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<'admin' | 'member'>('member');
  const [submitting, setSubmitting] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<GroupRecord | null>(null);
  const [confirmLeave, setConfirmLeave] = useState<GroupRecord | null>(null);
  const [confirmRemoveMember, setConfirmRemoveMember] = useState<GroupMemberRecord | null>(null);

  const activeGroup = useMemo(
    () => (selectedGroupId ? data.groupsById.get(selectedGroupId) ?? null : null),
    [selectedGroupId, data.groupsById],
  );

  const activeMembers = activeGroup ? data.membersByGroup[activeGroup.id] ?? [] : [];
  const activeActivities = activeGroup ? data.activitiesByGroup[activeGroup.id] ?? [] : [];
  const activeSimp = activeGroup ? data.simplificationsByGroup[activeGroup.id] : null;
  const isAdmin = activeGroup ? activeGroup.adminIds.includes(user.uid) : false;
  const isOwner = activeGroup ? activeGroup.ownerId === user.uid : false;

  const copyInviteCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      notify(`Invite code ${code} copied to clipboard.`, 'success');
    } catch {
      notify(`Invite code: ${code}`, 'info');
    }
  };

  const copyInviteLink = async (code: string) => {
    const url = `${window.location.origin}${window.location.pathname}?invite=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      notify('Shareable invite link copied to clipboard.', 'success');
    } catch {
      notify(`Invite link: ${url}`, 'info');
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    setSubmitting(true);
    try {
      await addGroupMember({
        group: activeGroup,
        actor: user,
        displayName: memberName,
        email: memberEmail,
        role: memberRole,
      });
      notify(`Added ${memberName.trim()} to ${activeGroup.name}.`, 'success');
      setMemberName('');
      setMemberEmail('');
      setMemberRole('member');
      setInviteOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add member.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAdmin = async (member: GroupMemberRecord) => {
    if (!activeGroup) return;
    try {
      const nextRole = member.role === 'admin' ? 'member' : 'admin';
      await toggleMemberAdminRole({ group: activeGroup, member, nextRole });
      notify(`${member.displayName} is now a group ${nextRole}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update role.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setSubmitting(true);
    try {
      await deleteGroup(confirmDelete.id, confirmDelete.inviteCode);
      notify(`Deleted "${confirmDelete.name}".`, 'success');
      if (selectedGroupId === confirmDelete.id) setSelectedGroupId(null);
      setConfirmDelete(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete group.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmLeave = async () => {
    if (!confirmLeave) return;
    setSubmitting(true);
    try {
      await leaveGroup({ group: confirmLeave, user });
      notify(`Left "${confirmLeave.name}".`, 'success');
      setSelectedGroupId(null);
      setConfirmLeave(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not leave group.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!activeGroup || !confirmRemoveMember) return;
    setSubmitting(true);
    try {
      await removeGroupMember({ group: activeGroup, member: confirmRemoveMember, actor: user });
      notify(`Removed ${confirmRemoveMember.displayName}.`, 'success');
      setConfirmRemoveMember(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not remove member.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (activeGroup) {
    const coverSrc = activeGroup.coverKey !== 'none' ? GROUP_COVER_IMAGES[activeGroup.coverKey] : null;
    const totalSpent = (data.expensesByGroup[activeGroup.id] ?? []).reduce(
      (acc, e) => acc + e.amountMinor,
      0,
    );

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedGroupId(null)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to groups
        </button>

        {/* Hero banner */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
          {coverSrc && (
            <div className="h-40 w-full relative overflow-hidden bg-slate-900">
              <img
                src={coverSrc}
                alt={`${activeGroup.name} cover`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
            </div>
          )}
          <div className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeGroup.type}
                <span className="mx-1.5" aria-hidden="true">·</span>
                {activeGroup.currency}
                <span className="mx-1.5" aria-hidden="true">·</span>
                {activeMembers.length} members
              </p>
              <h1 className="mt-1 font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {activeGroup.name}
              </h1>
              {activeGroup.description && (
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                  {activeGroup.description}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => copyInviteCode(activeGroup.inviteCode)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-mono font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                title="Copy invite code"
              >
                <Copy className="h-3.5 w-3.5" />
                {activeGroup.inviteCode}
              </button>
              <button
                type="button"
                onClick={() => copyInviteLink(activeGroup.inviteCode)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Copy link
              </button>
              <button
                type="button"
                onClick={() => onOpenAddExpense(activeGroup.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#0B1117] hover:opacity-90 transition-opacity"
              >
                <Plus className="h-3.5 w-3.5" />
                Add expense
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onOpenEditGroup(activeGroup)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
              )}
              {isOwner ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(activeGroup)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 px-3 py-2 text-xs font-medium text-[#C2362B] dark:text-[#E86358] hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmLeave(activeGroup)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Leave
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B1117]/40 px-6 py-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Total spend</p>
              <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                {formatMinor(totalSpent, activeGroup.currency)}
              </p>
            </div>
            <div className="pl-6">
              <p className="text-xs text-slate-500 dark:text-slate-400">Expenses</p>
              <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                {(data.expensesByGroup[activeGroup.id] ?? []).length}
              </p>
            </div>
            <div className="pl-6">
              <p className="text-xs text-slate-500 dark:text-slate-400">Simplified transfers</p>
              <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                {activeSimp?.simplifiedTransactionCount ?? 0}
              </p>
            </div>
          </div>
        </div>

        {/* Members & Audit Log */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Members</h2>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setInviteOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add member
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {activeMembers.map((m) => {
                const bal = activeSimp?.netBalances.find((b) => b.memberId === m.memberId);
                const net = bal?.netMinor ?? 0;
                const isGroupOwner = Boolean(m.userId && m.userId === activeGroup.ownerId);
                return (
                  <div key={m.memberId} className="flex items-center justify-between gap-4 px-6 py-3.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {getInitials(m.displayName)}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {m.displayName}
                          {m.userId === user.uid && (
                            <span className="ml-1.5 text-xs text-slate-400">(You)</span>
                          )}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {isGroupOwner ? 'Owner' : m.role === 'admin' ? 'Admin' : 'Member'}
                          {m.email && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              {m.email}
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`font-mono text-xs tabular-nums font-medium ${
                          net > 0
                            ? 'text-[#0F6B4D] dark:text-[#1FA879]'
                            : net < 0
                              ? 'text-[#C2362B] dark:text-[#E86358]'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {formatMinor(net, activeGroup.currency, { signed: true })}
                      </span>

                      {isAdmin && !isGroupOwner && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleToggleAdmin(m)}
                            title={m.role === 'admin' ? 'Demote to member' : 'Promote to admin'}
                            className="rounded-md p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Shield className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveMember(m)}
                            title="Remove member"
                            className="rounded-md p-1.5 text-slate-400 hover:text-[#C2362B] hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Immutable audit log</h2>
            </div>
            {activeActivities.length === 0 ? (
              <p className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
                No logged events yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                {activeActivities.map((act) => (
                  <div key={act.id} className="px-6 py-3.5 text-xs">
                    <p className="text-slate-800 dark:text-slate-200 leading-snug">{act.summary}</p>
                    <p className="mt-1 text-slate-500 dark:text-slate-400">
                      {act.actorName}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {act.actionType.replace(/_/g, ' ')}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(act.createdAtMs).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Add Member Modal */}
        <Modal
          open={inviteOpen}
          onClose={() => setInviteOpen(false)}
          title="Add group member"
          description="Add a collaborator directly to split bills now, or share the group invite code for live account sync."
          size="sm"
        >
          <form onSubmit={handleAddMember} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Full name
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="e.g., Priya Sharma"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2 text-sm focus:border-[#0F6B4D] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email address (optional)
              </label>
              <input
                type="email"
                maxLength={254}
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="priya@example.com"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2 text-sm focus:border-[#0F6B4D] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Role
              </label>
              <select
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as 'admin' | 'member')}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3 py-2 text-sm focus:border-[#0F6B4D] focus:outline-none"
              >
                <option value="member">Member</option>
                <option value="admin">Group Admin</option>
              </select>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-4 py-2 text-sm font-semibold text-white dark:text-[#0B1117]"
              >
                {submitting ? 'Adding...' : 'Add member'}
              </button>
            </div>
          </form>
        </Modal>

        <ConfirmDialog
          open={Boolean(confirmDelete)}
          title="Delete group?"
          message={`Permanently delete "${confirmDelete?.name}" and deactivate its invite code? This cannot be undone.`}
          confirmLabel="Delete group"
          destructive
          loading={submitting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setConfirmDelete(null)}
        />
        <ConfirmDialog
          open={Boolean(confirmLeave)}
          title="Leave group?"
          message={`You will lose access to "${confirmLeave?.name}" until re-invited.`}
          confirmLabel="Leave group"
          destructive
          loading={submitting}
          onConfirm={handleConfirmLeave}
          onCancel={() => setConfirmLeave(null)}
        />
        <ConfirmDialog
          open={Boolean(confirmRemoveMember)}
          title="Remove member?"
          message={`Remove ${confirmRemoveMember?.displayName} from "${activeGroup.name}"? Existing expenses referencing them remain intact for audit accuracy.`}
          confirmLabel="Remove"
          destructive
          loading={submitting}
          onConfirm={handleConfirmRemoveMember}
          onCancel={() => setConfirmRemoveMember(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Groups</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage trips, households, teams, invite links, and member permissions.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenJoinGroup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <KeyRound className="h-4 w-4" />
            Join with code
          </button>
          <button
            type="button"
            onClick={onOpenCreateGroup}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-4 py-2 text-sm font-medium text-white dark:text-[#0B1117] hover:opacity-90 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            New group
          </button>
        </div>
      </div>

      {data.groups.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No groups created"
          description="Create a group to track shared bills with friends, roommates, family, or coworkers."
          actions={
            <button
              type="button"
              onClick={onOpenCreateGroup}
              className="rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-4 py-2.5 text-sm font-semibold text-white dark:text-[#0B1117]"
            >
              Create first group
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {data.groups.map((group) => {
            const members = data.membersByGroup[group.id] ?? [];
            const exps = data.expensesByGroup[group.id] ?? [];
            const totalSpent = exps.reduce((acc, e) => acc + e.amountMinor, 0);
            const simp = data.simplificationsByGroup[group.id];
            const me = members.find((m) => m.userId === user.uid);
            const myNet = simp?.netBalances.find((b) => b.memberId === (me?.memberId ?? user.uid))?.netMinor ?? 0;
            const coverSrc = group.coverKey !== 'none' ? GROUP_COVER_IMAGES[group.coverKey] : null;

            return (
              <button
                key={group.id}
                type="button"
                onClick={() => setSelectedGroupId(group.id)}
                className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden hover:border-slate-300 dark:hover:border-slate-600 transition-colors flex flex-col"
              >
                <div className="h-36 w-full overflow-hidden bg-slate-100 dark:bg-slate-800 relative">
                  {coverSrc ? (
                    <img
                      src={coverSrc}
                      alt={group.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center bg-gradient-to-br from-slate-200 to-slate-100 dark:from-slate-800 dark:to-slate-900">
                      <Users className="h-8 w-8 text-slate-400" />
                    </div>
                  )}
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {group.type}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {members.length} members
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {group.currency}
                    </p>
                    <h2 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {group.name}
                    </h2>
                    {group.description && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {group.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      Spend <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">{formatMinor(totalSpent, group.currency, { compact: true })}</span>
                    </span>
                    <span
                      className={`font-mono tabular-nums font-medium ${
                        myNet > 0
                          ? 'text-[#0F6B4D] dark:text-[#1FA879]'
                          : myNet < 0
                            ? 'text-[#C2362B] dark:text-[#E86358]'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatMinor(myNet, group.currency, { signed: true, compact: true })}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
