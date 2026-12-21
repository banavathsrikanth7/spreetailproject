import { useEffect, useState, useMemo } from 'react';
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import {
  mapActivityDoc,
  mapExpenseDoc,
  mapGroupDoc,
  mapMemberDoc,
  mapNotificationDoc,
  mapSettlementDoc,
} from '../lib/firestoreService.ts';
import { simplifyGroupDebts, type DebtSimplificationResult } from '../lib/debtSimplifier.ts';
import { financeCache } from '../lib/cache.ts';
import type {
  ActivityLogRecord,
  ExpenseRecord,
  GroupMemberRecord,
  GroupRecord,
  NotificationRecord,
  SettlementRecord,
  UserProfile,
} from '../types/domain.ts';

export interface WorkspaceData {
  groups: GroupRecord[];
  groupsById: Map<string, GroupRecord>;
  membersByGroup: Record<string, GroupMemberRecord[]>;
  expensesByGroup: Record<string, ExpenseRecord[]>;
  settlementsByGroup: Record<string, SettlementRecord[]>;
  activitiesByGroup: Record<string, ActivityLogRecord[]>;
  allExpenses: ExpenseRecord[];
  allSettlements: SettlementRecord[];
  allActivities: ActivityLogRecord[];
  notifications: NotificationRecord[];
  unreadCount: number;
  simplificationsByGroup: Record<string, DebtSimplificationResult>;
  loadingGroups: boolean;
  error: string | null;
}

export function useWorkspaceData(authReady: boolean, user: UserProfile | null): WorkspaceData {
  const uid = user?.uid ?? null;

  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [membersByGroup, setMembersByGroup] = useState<Record<string, GroupMemberRecord[]>>({});
  const [expensesByGroup, setExpensesByGroup] = useState<Record<string, ExpenseRecord[]>>({});
  const [settlementsByGroup, setSettlementsByGroup] = useState<Record<string, SettlementRecord[]>>({});
  const [activitiesByGroup, setActivitiesByGroup] = useState<Record<string, ActivityLogRecord[]>>({});
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  // 1. Live subscription to user's groups
  useEffect(() => {
    if (!authReady || !uid) {
      setGroups([]);
      setMembersByGroup({});
      setExpensesByGroup({});
      setSettlementsByGroup({});
      setActivitiesByGroup({});
      setLoadingGroups(false);
      return;
    }

    setLoadingGroups(true);
    setError(null);
    const groupsQ = query(
      collection(db, 'groups'),
      where('memberIds', 'array-contains', uid),
      limit(30),
    );

    const unsub = onSnapshot(
      groupsQ,
      (snap) => {
        const list = snap.docs
          .map((d) => mapGroupDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setGroups(list);
        setLoadingGroups(false);
      },
      (err) => {
        setError('Unable to load groups. Check connection and try again.');
        setLoadingGroups(false);
        handleFirestoreError(err, OperationType.LIST, 'groups');
      },
    );

    return unsub;
  }, [authReady, uid]);

  // 2. Live subscription to user's notifications
  useEffect(() => {
    if (!authReady || !uid) {
      setNotifications([]);
      return;
    }

    const notifQ = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );

    const unsub = onSnapshot(
      notifQ,
      (snap) => {
        setNotifications(
          snap.docs.map((d) => mapNotificationDoc(d.id, d.data() as Record<string, unknown>)),
        );
      },
      (err) => {
        console.error('Notification listener fallback:', err);
      },
    );

    return unsub;
  }, [authReady, uid]);

  // 3. Live subcollection listeners for active groups (keyed on stable group ID list)
  const groupIdsKey = useMemo(
    () => groups.map((g) => g.id).sort().join(','),
    [groups],
  );

  useEffect(() => {
    if (!authReady || !uid || !groupIdsKey) {
      return;
    }

    const ids = groupIdsKey.split(',').filter(Boolean);
    const unsubs: Unsubscribe[] = [];

    for (const groupId of ids) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'groups', groupId, 'members'), limit(25)),
          (snap) => {
            const list = snap.docs
              .map((d) => mapMemberDoc(d.id, d.data() as Record<string, unknown>))
              .sort((a, b) => a.displayName.localeCompare(b.displayName));
            financeCache.invalidateGroup(groupId);
            setMembersByGroup((prev) => ({ ...prev, [groupId]: list }));
          },
          (err) => console.error(`Members listener failed for ${groupId}:`, err),
        ),
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'groups', groupId, 'expenses'), orderBy('date', 'desc'), limit(100)),
          (snap) => {
            const list = snap.docs.map((d) => mapExpenseDoc(d.id, d.data() as Record<string, unknown>));
            financeCache.invalidateGroup(groupId);
            setExpensesByGroup((prev) => ({ ...prev, [groupId]: list }));
          },
          (err) => console.error(`Expenses listener failed for ${groupId}:`, err),
        ),
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'groups', groupId, 'settlements'), orderBy('createdAt', 'desc'), limit(60)),
          (snap) => {
            const list = snap.docs.map((d) => mapSettlementDoc(d.id, d.data() as Record<string, unknown>));
            financeCache.invalidateGroup(groupId);
            setSettlementsByGroup((prev) => ({ ...prev, [groupId]: list }));
          },
          (err) => console.error(`Settlements listener failed for ${groupId}:`, err),
        ),
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'groups', groupId, 'activities'), orderBy('createdAt', 'desc'), limit(40)),
          (snap) => {
            const list = snap.docs.map((d) => mapActivityDoc(d.id, d.data() as Record<string, unknown>));
            setActivitiesByGroup((prev) => ({ ...prev, [groupId]: list }));
          },
          (err) => console.error(`Activities listener failed for ${groupId}:`, err),
        ),
      );
    }

    return () => {
      for (const fn of unsubs) fn();
    };
  }, [authReady, uid, groupIdsKey]);

  const groupsById = useMemo(() => {
    const map = new Map<string, GroupRecord>();
    groups.forEach((g) => map.set(g.id, g));
    return map;
  }, [groups]);

  const allExpenses = useMemo(
    () =>
      Object.values(expensesByGroup)
        .flat()
        .sort((a, b) => (b.date !== a.date ? b.date.localeCompare(a.date) : b.createdAtMs - a.createdAtMs)),
    [expensesByGroup],
  );

  const allSettlements = useMemo(
    () =>
      Object.values(settlementsByGroup)
        .flat()
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [settlementsByGroup],
  );

  const allActivities = useMemo(
    () =>
      Object.values(activitiesByGroup)
        .flat()
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [activitiesByGroup],
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications],
  );

  const simplificationsByGroup = useMemo(() => {
    const map: Record<string, DebtSimplificationResult> = {};
    for (const g of groups) {
      const cacheKey = `group:${g.id}:simplification`;
      const cached = financeCache.get<DebtSimplificationResult>(cacheKey);
      if (cached) {
        map[g.id] = cached;
      } else {
        const result = simplifyGroupDebts(
          membersByGroup[g.id] ?? [],
          expensesByGroup[g.id] ?? [],
          settlementsByGroup[g.id] ?? [],
          g.currency,
        );
        financeCache.set(cacheKey, result, 30_000);
        map[g.id] = result;
      }
    }
    return map;
  }, [groups, membersByGroup, expensesByGroup, settlementsByGroup]);

  return {
    groups,
    groupsById,
    membersByGroup,
    expensesByGroup,
    settlementsByGroup,
    activitiesByGroup,
    allExpenses,
    allSettlements,
    allActivities,
    notifications,
    unreadCount,
    simplificationsByGroup,
    loadingGroups,
    error,
  };
}
