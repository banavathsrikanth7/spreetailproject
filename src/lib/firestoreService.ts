import {
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  collection,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { financeCache } from './cache.ts';
import type {
  ActivityActionType,
  ActivityLogRecord,
  ChatMessageRecord,
  CoverKey,
  CurrencyCode,
  ExpenseCategory,
  ExpenseRecord,
  ExpenseSplitItem,
  GroupMemberRecord,
  GroupRecord,
  GroupType,
  NotificationRecord,
  NotificationType,
  SettlementRecord,
  SplitMethod,
  UserProfile,
} from '../types/domain.ts';
import {
  chatMessageSchema,
  expenseInputSchema,
  groupFormSchema,
  inviteCodeSchema,
  memberFormSchema,
  profileUpdateSchema,
  settlementInputSchema,
} from './validation.ts';
import { calculateExpenseSplits } from './expenseSplitter.ts';

function toMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number') return ts;
  if (ts && typeof ts === 'object' && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return Date.now();
}

export function generateId(prefix = 'id'): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

// ---------------------------------------------------------------------------
// User Profile
// ---------------------------------------------------------------------------
export async function syncUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  try {
    const ref = doc(db, 'users', params.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: data.uid,
        email: data.email,
        displayName: data.displayName,
        photoURL: data.photoURL || '',
        defaultCurrency: (data.defaultCurrency as CurrencyCode) || 'INR',
      };
    }

    const safeName = (params.displayName || params.email.split('@')[0] || 'User').slice(0, 100);
    const payload = {
      uid: params.uid,
      email: params.email.slice(0, 254),
      displayName: safeName,
      photoURL: (params.photoURL || '').slice(0, 500),
      defaultCurrency: 'INR' as CurrencyCode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      uid: payload.uid,
      email: payload.email,
      displayName: payload.displayName,
      photoURL: payload.photoURL,
      defaultCurrency: payload.defaultCurrency,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  input: { displayName: string; defaultCurrency: CurrencyCode },
): Promise<void> {
  const parsed = profileUpdateSchema.parse(input);
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: parsed.displayName,
      defaultCurrency: parsed.defaultCurrency,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Document Mappers
// ---------------------------------------------------------------------------
export function mapGroupDoc(id: string, data: Record<string, unknown>): GroupRecord {
  return {
    id,
    name: String(data.name ?? ''),
    description: String(data.description ?? ''),
    type: (data.type as GroupType) ?? 'Friends',
    currency: (data.currency as CurrencyCode) ?? 'INR',
    coverKey: (data.coverKey as CoverKey) ?? 'none',
    ownerId: String(data.ownerId ?? ''),
    inviteCode: String(data.inviteCode ?? ''),
    memberIds: Array.isArray(data.memberIds) ? (data.memberIds as string[]) : [],
    adminIds: Array.isArray(data.adminIds) ? (data.adminIds as string[]) : [],
    archived: Boolean(data.archived),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export function mapMemberDoc(id: string, data: Record<string, unknown>): GroupMemberRecord {
  return {
    id,
    memberId: String(data.memberId ?? id),
    userId: String(data.userId ?? ''),
    displayName: String(data.displayName ?? ''),
    email: String(data.email ?? ''),
    role: data.role === 'admin' ? 'admin' : 'member',
    isPlaceholder: Boolean(data.isPlaceholder),
    joinedAtMs: toMillis(data.joinedAt),
  };
}

export function mapExpenseDoc(id: string, data: Record<string, unknown>): ExpenseRecord {
  return {
    id,
    groupId: String(data.groupId ?? ''),
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    amountMinor: Number(data.amountMinor ?? 0),
    currency: (data.currency as CurrencyCode) ?? 'INR',
    category: (data.category as ExpenseCategory) ?? 'Other',
    splitMethod: (data.splitMethod as SplitMethod) ?? 'equal',
    paidByMemberId: String(data.paidByMemberId ?? ''),
    paidByName: String(data.paidByName ?? ''),
    date: String(data.date ?? ''),
    splits: Array.isArray(data.splits) ? (data.splits as ExpenseSplitItem[]) : [],
    createdByUid: String(data.createdByUid ?? ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export function mapSettlementDoc(id: string, data: Record<string, unknown>): SettlementRecord {
  return {
    id,
    groupId: String(data.groupId ?? ''),
    fromMemberId: String(data.fromMemberId ?? ''),
    fromName: String(data.fromName ?? ''),
    toMemberId: String(data.toMemberId ?? ''),
    toName: String(data.toName ?? ''),
    amountMinor: Number(data.amountMinor ?? 0),
    currency: (data.currency as CurrencyCode) ?? 'INR',
    status: (data.status as SettlementRecord['status']) ?? 'pending',
    note: String(data.note ?? ''),
    idempotencyKey: String(data.idempotencyKey ?? ''),
    createdByUid: String(data.createdByUid ?? ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export function mapMessageDoc(id: string, data: Record<string, unknown>): ChatMessageRecord {
  return {
    id,
    groupId: String(data.groupId ?? ''),
    senderUid: String(data.senderUid ?? ''),
    senderName: String(data.senderName ?? ''),
    text: String(data.text ?? ''),
    edited: Boolean(data.edited),
    deleted: Boolean(data.deleted),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export function mapActivityDoc(id: string, data: Record<string, unknown>): ActivityLogRecord {
  return {
    id,
    groupId: String(data.groupId ?? ''),
    actorUid: String(data.actorUid ?? ''),
    actorName: String(data.actorName ?? ''),
    actionType: (data.actionType as ActivityActionType) ?? 'expense_created',
    summary: String(data.summary ?? ''),
    entityId: String(data.entityId ?? ''),
    amountMinor: Number(data.amountMinor ?? 0),
    currency: (data.currency as CurrencyCode) ?? 'INR',
    createdAtMs: toMillis(data.createdAt),
  };
}

export function mapNotificationDoc(id: string, data: Record<string, unknown>): NotificationRecord {
  return {
    id,
    recipientUid: String(data.recipientUid ?? ''),
    groupId: String(data.groupId ?? ''),
    groupName: String(data.groupName ?? ''),
    type: (data.type as NotificationType) ?? 'expense_created',
    title: String(data.title ?? ''),
    message: String(data.message ?? ''),
    isRead: Boolean(data.isRead),
    createdAtMs: toMillis(data.createdAt),
  };
}

// ---------------------------------------------------------------------------
// Group CRUD & Membership
// ---------------------------------------------------------------------------
export async function createGroup(params: {
  owner: UserProfile;
  name: string;
  description: string;
  type: GroupType;
  currency: CurrencyCode;
  coverKey: CoverKey;
}): Promise<string> {
  const parsed = groupFormSchema.parse({
    name: params.name,
    description: params.description,
    type: params.type,
    currency: params.currency,
    coverKey: params.coverKey,
  });

  const groupId = generateId('grp');
  const inviteCode = generateInviteCode();
  const actId = generateId('act');

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'groups', groupId), {
      name: parsed.name,
      description: parsed.description,
      type: parsed.type,
      currency: parsed.currency,
      coverKey: parsed.coverKey,
      ownerId: params.owner.uid,
      inviteCode,
      memberIds: [params.owner.uid],
      adminIds: [params.owner.uid],
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'groups', groupId, 'members', params.owner.uid), {
      memberId: params.owner.uid,
      userId: params.owner.uid,
      displayName: params.owner.displayName.slice(0, 80),
      email: params.owner.email.slice(0, 254),
      role: 'admin',
      isPlaceholder: false,
      joinedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'joinInvites', inviteCode), {
      inviteCode,
      groupId,
      groupName: parsed.name,
      groupType: parsed.type,
      createdByUid: params.owner.uid,
      active: true,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'groups', groupId, 'activities', actId), {
      groupId,
      actorUid: params.owner.uid,
      actorName: params.owner.displayName.slice(0, 80),
      actionType: 'group_created',
      summary: `Created group "${parsed.name}" (${parsed.type}, ${parsed.currency})`,
      entityId: groupId,
      amountMinor: 0,
      currency: parsed.currency,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    financeCache.invalidateGroup(groupId);
    return groupId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${groupId}`);
  }
}

export async function updateGroup(
  groupId: string,
  input: {
    name: string;
    description: string;
    type: GroupType;
    currency: CurrencyCode;
    coverKey: CoverKey;
    archived?: boolean;
  },
): Promise<void> {
  const parsed = groupFormSchema.parse(input);
  try {
    await updateDoc(doc(db, 'groups', groupId), {
      name: parsed.name,
      description: parsed.description,
      type: parsed.type,
      currency: parsed.currency,
      coverKey: parsed.coverKey,
      archived: Boolean(input.archived),
      updatedAt: serverTimestamp(),
    });
    financeCache.invalidateGroup(groupId);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${groupId}`);
  }
}

export async function deleteGroup(groupId: string, inviteCode?: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (inviteCode) {
      batch.delete(doc(db, 'joinInvites', inviteCode));
    }
    batch.delete(doc(db, 'groups', groupId));
    await batch.commit();
    financeCache.invalidateGroup(groupId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `groups/${groupId}`);
  }
}

export async function joinGroupByInviteCode(params: {
  inviteCode: string;
  user: UserProfile;
}): Promise<{ groupId: string; groupName: string }> {
  const code = inviteCodeSchema.parse(params.inviteCode);
  const path = `joinInvites/${code}`;
  try {
    const inviteSnap = await getDoc(doc(db, 'joinInvites', code));
    if (!inviteSnap.exists()) {
      throw new Error('Invite code not found. Double-check the code and try again.');
    }
    const invite = inviteSnap.data();
    if (!invite.active) {
      throw new Error('This invite link is no longer active.');
    }

    const groupId = String(invite.groupId);
    const groupRef = doc(db, 'groups', groupId);
    const actId = generateId('act');

    const batch = writeBatch(db);
    batch.update(groupRef, {
      memberIds: arrayUnion(params.user.uid),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'groups', groupId, 'members', params.user.uid), {
      memberId: params.user.uid,
      userId: params.user.uid,
      displayName: params.user.displayName.slice(0, 80),
      email: params.user.email.slice(0, 254),
      role: 'member',
      isPlaceholder: false,
      joinedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'groups', groupId, 'activities', actId), {
      groupId,
      actorUid: params.user.uid,
      actorName: params.user.displayName.slice(0, 80),
      actionType: 'member_added',
      summary: `${params.user.displayName} joined using invite code ${code}`,
      entityId: params.user.uid,
      amountMinor: 0,
      currency: 'INR',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    financeCache.invalidateGroup(groupId);
    return { groupId, groupName: String(invite.groupName ?? 'Group') };
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Invite code') || error.message.includes('invite link'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addGroupMember(params: {
  group: GroupRecord;
  actor: UserProfile;
  displayName: string;
  email: string;
  role: 'admin' | 'member';
}): Promise<string> {
  const parsed = memberFormSchema.parse({
    displayName: params.displayName,
    email: params.email,
    role: params.role,
  });

  const memberId = generateId('mem');
  const actId = generateId('act');

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', params.group.id, 'members', memberId), {
      memberId,
      userId: '',
      displayName: parsed.displayName,
      email: parsed.email,
      role: parsed.role,
      isPlaceholder: true,
      joinedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'groups', params.group.id, 'activities', actId), {
      groupId: params.group.id,
      actorUid: params.actor.uid,
      actorName: params.actor.displayName.slice(0, 80),
      actionType: 'member_added',
      summary: `Added ${parsed.displayName}${parsed.email ? ` (${parsed.email})` : ''} to the group`,
      entityId: memberId,
      amountMinor: 0,
      currency: params.group.currency,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    financeCache.invalidateGroup(params.group.id);
    return memberId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${params.group.id}/members/${memberId}`);
  }
}

export async function toggleMemberAdminRole(params: {
  group: GroupRecord;
  member: GroupMemberRecord;
  nextRole: 'admin' | 'member';
}): Promise<void> {
  if (params.member.userId && params.member.userId === params.group.ownerId && params.nextRole !== 'admin') {
    throw new Error('The group owner must remain an administrator.');
  }
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', params.group.id, 'members', params.member.memberId), {
      role: params.nextRole,
    });
    if (params.member.userId) {
      batch.update(doc(db, 'groups', params.group.id), {
        adminIds: params.nextRole === 'admin' ? arrayUnion(params.member.userId) : arrayRemove(params.member.userId),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    financeCache.invalidateGroup(params.group.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${params.group.id}/members/${params.member.memberId}`);
  }
}

export async function removeGroupMember(params: {
  group: GroupRecord;
  member: GroupMemberRecord;
  actor: UserProfile;
}): Promise<void> {
  if (params.member.userId && params.member.userId === params.group.ownerId) {
    throw new Error('The group owner cannot be removed.');
  }
  const actId = generateId('act');
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'groups', params.group.id, 'members', params.member.memberId));
    if (params.member.userId) {
      batch.update(doc(db, 'groups', params.group.id), {
        memberIds: arrayRemove(params.member.userId),
        adminIds: arrayRemove(params.member.userId),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'groups', params.group.id, 'activities', actId), {
      groupId: params.group.id,
      actorUid: params.actor.uid,
      actorName: params.actor.displayName.slice(0, 80),
      actionType: 'member_removed',
      summary: `Removed ${params.member.displayName} from the group`,
      entityId: params.member.memberId,
      amountMinor: 0,
      currency: params.group.currency,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    financeCache.invalidateGroup(params.group.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `groups/${params.group.id}/members/${params.member.memberId}`);
  }
}

export async function leaveGroup(params: {
  group: GroupRecord;
  user: UserProfile;
}): Promise<void> {
  if (params.user.uid === params.group.ownerId) {
    throw new Error('As group owner, delete the group or keep membership active.');
  }
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', params.group.id), {
      memberIds: arrayRemove(params.user.uid),
      adminIds: arrayRemove(params.user.uid),
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'groups', params.group.id, 'members', params.user.uid));
    await batch.commit();
    financeCache.invalidateGroup(params.group.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${params.group.id}`);
  }
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------
export async function saveExpense(params: {
  existingExpenseId?: string;
  group: GroupRecord;
  actor: UserProfile;
  title: string;
  description: string;
  amountMinor: number;
  currency: CurrencyCode;
  category: ExpenseCategory;
  splitMethod: SplitMethod;
  paidByMemberId: string;
  paidByName: string;
  date: string;
  splits: ExpenseSplitItem[];
}): Promise<string> {
  const parsed = expenseInputSchema.parse({
    groupId: params.group.id,
    title: params.title,
    description: params.description,
    amountMinor: params.amountMinor,
    currency: params.currency,
    category: params.category,
    splitMethod: params.splitMethod,
    paidByMemberId: params.paidByMemberId,
    date: params.date,
  });

  const sumSplits = params.splits.reduce((acc, s) => acc + s.amountMinor, 0);
  if (sumSplits !== parsed.amountMinor) {
    throw new Error('Split allocations do not sum to the total expense amount.');
  }

  const isUpdate = Boolean(params.existingExpenseId);
  const expenseId = params.existingExpenseId ?? generateId('exp');
  const actId = generateId('act');

  try {
    const batch = writeBatch(db);
    const expRef = doc(db, 'groups', params.group.id, 'expenses', expenseId);

    if (isUpdate) {
      batch.update(expRef, {
        title: parsed.title,
        description: parsed.description,
        amountMinor: parsed.amountMinor,
        currency: parsed.currency,
        category: parsed.category,
        splitMethod: parsed.splitMethod,
        paidByMemberId: parsed.paidByMemberId,
        paidByName: params.paidByName.slice(0, 80),
        date: parsed.date,
        splits: params.splits,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(expRef, {
        groupId: params.group.id,
        title: parsed.title,
        description: parsed.description,
        amountMinor: parsed.amountMinor,
        currency: parsed.currency,
        category: parsed.category,
        splitMethod: parsed.splitMethod,
        paidByMemberId: parsed.paidByMemberId,
        paidByName: params.paidByName.slice(0, 80),
        date: parsed.date,
        splits: params.splits,
        createdByUid: params.actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'groups', params.group.id, 'activities', actId), {
      groupId: params.group.id,
      actorUid: params.actor.uid,
      actorName: params.actor.displayName.slice(0, 80),
      actionType: isUpdate ? 'expense_updated' : 'expense_created',
      summary: `${isUpdate ? 'Updated' : 'Added'} expense "${parsed.title}" paid by ${params.paidByName}`,
      entityId: expenseId,
      amountMinor: parsed.amountMinor,
      currency: parsed.currency,
      createdAt: serverTimestamp(),
    });

    // Notify other authenticated members of the group
    for (const memberUid of params.group.memberIds) {
      if (memberUid === params.actor.uid) continue;
      const notifId = generateId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        recipientUid: memberUid,
        groupId: params.group.id,
        groupName: params.group.name.slice(0, 80),
        type: isUpdate ? 'expense_updated' : 'expense_created',
        title: isUpdate ? 'Expense updated' : 'New expense added',
        message: `${params.actor.displayName} ${isUpdate ? 'updated' : 'added'} "${parsed.title}" in ${params.group.name}.`,
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    financeCache.invalidateGroup(params.group.id);
    return expenseId;
  } catch (error) {
    handleFirestoreError(error, isUpdate ? OperationType.UPDATE : OperationType.CREATE, `groups/${params.group.id}/expenses/${expenseId}`);
  }
}

export async function deleteExpense(params: {
  group: GroupRecord;
  expense: ExpenseRecord;
  actor: UserProfile;
}): Promise<void> {
  const actId = generateId('act');
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'groups', params.group.id, 'expenses', params.expense.id));
    batch.set(doc(db, 'groups', params.group.id, 'activities', actId), {
      groupId: params.group.id,
      actorUid: params.actor.uid,
      actorName: params.actor.displayName.slice(0, 80),
      actionType: 'expense_deleted',
      summary: `Deleted expense "${params.expense.title}"`,
      entityId: params.expense.id,
      amountMinor: params.expense.amountMinor,
      currency: params.expense.currency,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    financeCache.invalidateGroup(params.group.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `groups/${params.group.id}/expenses/${params.expense.id}`);
  }
}

// ---------------------------------------------------------------------------
// Settlements (Idempotency Key + Terminal State Locking)
// ---------------------------------------------------------------------------
export async function createSettlement(params: {
  group: GroupRecord;
  actor: UserProfile;
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  amountMinor: number;
  currency: CurrencyCode;
  status: 'pending' | 'confirmed';
  note: string;
  idempotencyKey: string;
}): Promise<{ id: string; duplicate: boolean }> {
  const parsed = settlementInputSchema.parse({
    groupId: params.group.id,
    fromMemberId: params.fromMemberId,
    toMemberId: params.toMemberId,
    amountMinor: params.amountMinor,
    currency: params.currency,
    note: params.note,
    idempotencyKey: params.idempotencyKey,
  });

  // Deterministic document ID from idempotency key prevents duplicate writes on retries
  const settlementId = `stl_${parsed.idempotencyKey.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 64)}`;
  const ref = doc(db, 'groups', params.group.id, 'settlements', settlementId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return { id: settlementId, duplicate: true };
    }

    const actId = generateId('act');
    const batch = writeBatch(db);
    batch.set(ref, {
      groupId: params.group.id,
      fromMemberId: parsed.fromMemberId,
      fromName: params.fromName.slice(0, 80),
      toMemberId: parsed.toMemberId,
      toName: params.toName.slice(0, 80),
      amountMinor: parsed.amountMinor,
      currency: parsed.currency,
      status: params.status,
      note: parsed.note,
      idempotencyKey: parsed.idempotencyKey,
      createdByUid: params.actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'groups', params.group.id, 'activities', actId), {
      groupId: params.group.id,
      actorUid: params.actor.uid,
      actorName: params.actor.displayName.slice(0, 80),
      actionType: params.status === 'confirmed' ? 'settlement_confirmed' : 'settlement_created',
      summary: `${params.status === 'confirmed' ? 'Settled' : 'Recorded pending settlement:'} ${params.fromName} to ${params.toName}`,
      entityId: settlementId,
      amountMinor: parsed.amountMinor,
      currency: parsed.currency,
      createdAt: serverTimestamp(),
    });

    for (const memberUid of params.group.memberIds) {
      if (memberUid === params.actor.uid) continue;
      const notifId = generateId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        recipientUid: memberUid,
        groupId: params.group.id,
        groupName: params.group.name.slice(0, 80),
        type: params.status === 'confirmed' ? 'settlement_confirmed' : 'settlement_created',
        title: params.status === 'confirmed' ? 'Settlement confirmed' : 'New settlement recorded',
        message: `${params.fromName} paid ${params.toName} in ${params.group.name}.`,
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    financeCache.invalidateGroup(params.group.id);
    return { id: settlementId, duplicate: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${params.group.id}/settlements/${settlementId}`);
  }
}

export async function transitionSettlementStatus(params: {
  group: GroupRecord;
  settlement: SettlementRecord;
  actor: UserProfile;
  nextStatus: 'confirmed' | 'cancelled';
  note?: string;
}): Promise<void> {
  if (params.settlement.status !== 'pending') {
    throw new Error('Only pending settlements can be updated.');
  }
  const actId = generateId('act');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', params.group.id, 'settlements', params.settlement.id), {
      status: params.nextStatus,
      note: (params.note ?? params.settlement.note).slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'groups', params.group.id, 'activities', actId), {
      groupId: params.group.id,
      actorUid: params.actor.uid,
      actorName: params.actor.displayName.slice(0, 80),
      actionType: params.nextStatus === 'confirmed' ? 'settlement_confirmed' : 'settlement_cancelled',
      summary: `${params.nextStatus === 'confirmed' ? 'Confirmed' : 'Cancelled'} settlement: ${params.settlement.fromName} to ${params.settlement.toName}`,
      entityId: params.settlement.id,
      amountMinor: params.settlement.amountMinor,
      currency: params.settlement.currency,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    financeCache.invalidateGroup(params.group.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${params.group.id}/settlements/${params.settlement.id}`);
  }
}

// ---------------------------------------------------------------------------
// Real-Time Group Chat
// ---------------------------------------------------------------------------
export async function sendChatMessage(params: {
  group: GroupRecord;
  sender: UserProfile;
  text: string;
}): Promise<string> {
  const parsed = chatMessageSchema.parse({ text: params.text });
  const msgId = generateId('msg');
  try {
    await setDoc(doc(db, 'groups', params.group.id, 'messages', msgId), {
      groupId: params.group.id,
      senderUid: params.sender.uid,
      senderName: params.sender.displayName.slice(0, 80),
      text: parsed.text,
      edited: false,
      deleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return msgId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${params.group.id}/messages/${msgId}`);
  }
}

export async function editChatMessage(params: {
  groupId: string;
  messageId: string;
  text: string;
}): Promise<void> {
  const parsed = chatMessageSchema.parse({ text: params.text });
  try {
    await updateDoc(doc(db, 'groups', params.groupId, 'messages', params.messageId), {
      text: parsed.text,
      edited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${params.groupId}/messages/${params.messageId}`);
  }
}

export async function deleteChatMessage(groupId: string, messageId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'groups', groupId, 'messages', messageId), {
      text: 'This message was deleted.',
      deleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${groupId}/messages/${messageId}`);
  }
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      isRead: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(notifications: NotificationRecord[]): Promise<void> {
  const unread = notifications.filter((n) => !n.isRead).slice(0, 400);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const n of unread) {
      batch.update(doc(db, 'notifications', n.id), { isRead: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export async function createPaymentReminder(params: {
  recipientUid: string;
  group: GroupRecord;
  title: string;
  message: string;
}): Promise<void> {
  const notifId = generateId('ntf');
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      recipientUid: params.recipientUid,
      groupId: params.group.id,
      groupName: params.group.name.slice(0, 80),
      type: 'reminder',
      title: params.title.slice(0, 120),
      message: params.message.slice(0, 400),
      isRead: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${notifId}`);
  }
}

// ---------------------------------------------------------------------------
// Group Detail One-Time Fetchers (for Analytics / Cross-group reports)
// ---------------------------------------------------------------------------
export async function fetchGroupMessagesOnce(groupId: string): Promise<ChatMessageRecord[]> {
  try {
    const q = query(
      collection(db, 'groups', groupId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapMessageDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `groups/${groupId}/messages`);
  }
}

// ---------------------------------------------------------------------------
// Explicit User-Triggered Sample Workspace Loader (Persists Real Firestore Docs)
// ---------------------------------------------------------------------------
export async function loadSampleWorkspace(user: UserProfile): Promise<void> {
  const existingQ = query(
    collection(db, 'groups'),
    where('memberIds', 'array-contains', user.uid),
    limit(1),
  );
  const existingSnap = await getDocs(existingQ);
  if (!existingSnap.empty) {
    throw new Error('Sample workspace is only available when you have no existing groups.');
  }

  const tripId = generateId('grp');
  const homeId = generateId('grp');
  const tripCode = generateInviteCode();
  const homeCode = generateInviteCode();

  const aaravId = generateId('mem');
  const meeraId = generateId('mem');
  const rohanId = generateId('mem');
  const ananyaId = generateId('mem');

  const today = new Date();
  const dateOffset = (daysAgo: number) => {
    const d = new Date(today.getTime() - daysAgo * 86_400_000);
    return d.toISOString().slice(0, 10);
  };

  try {
    const batch = writeBatch(db);

    // Group 1: Ladakh Roadtrip
    batch.set(doc(db, 'groups', tripId), {
      name: 'Ladakh Roadtrip',
      description: 'Fuel, homestays, permits, and meals for our Himalayan drive.',
      type: 'Trip',
      currency: user.defaultCurrency,
      coverKey: 'trip',
      ownerId: user.uid,
      inviteCode: tripCode,
      memberIds: [user.uid],
      adminIds: [user.uid],
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'joinInvites', tripCode), {
      inviteCode: tripCode,
      groupId: tripId,
      groupName: 'Ladakh Roadtrip',
      groupType: 'Trip',
      createdByUid: user.uid,
      active: true,
      createdAt: serverTimestamp(),
    });

    const tripMembers = [
      { id: user.uid, userId: user.uid, name: user.displayName, email: user.email, role: 'admin', isPlaceholder: false },
      { id: aaravId, userId: '', name: 'Aarav Mehta', email: 'aarav@example.com', role: 'member', isPlaceholder: true },
      { id: meeraId, userId: '', name: 'Meera Nair', email: 'meera@example.com', role: 'member', isPlaceholder: true },
      { id: rohanId, userId: '', name: 'Rohan Kulkarni', email: 'rohan@example.com', role: 'member', isPlaceholder: true },
    ];
    for (const m of tripMembers) {
      batch.set(doc(db, 'groups', tripId, 'members', m.id), {
        memberId: m.id,
        userId: m.userId,
        displayName: m.name.slice(0, 80),
        email: m.email.slice(0, 254),
        role: m.role,
        isPlaceholder: m.isPlaceholder,
        joinedAt: serverTimestamp(),
      });
    }

    // Expense 1 (Equal split)
    const exp1Amount = 480000; // 4,800.00
    const exp1Splits = calculateExpenseSplits(
      exp1Amount,
      'equal',
      tripMembers.map((m) => ({ memberId: m.id, displayName: m.name, rawValue: 1 })),
    ).splits;
    const exp1Id = generateId('exp');
    batch.set(doc(db, 'groups', tripId, 'expenses', exp1Id), {
      groupId: tripId,
      title: 'Pangong Lake Homestay (2 nights)',
      description: 'Two wooden cottages booked near Spangmik.',
      amountMinor: exp1Amount,
      currency: user.defaultCurrency,
      category: 'Accommodation',
      splitMethod: 'equal',
      paidByMemberId: user.uid,
      paidByName: user.displayName.slice(0, 80),
      date: dateOffset(18),
      splits: exp1Splits,
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Expense 2 (Shares split)
    const exp2Amount = 360000; // 3,600.00
    const exp2Splits = calculateExpenseSplits(exp2Amount, 'shares', [
      { memberId: user.uid, displayName: user.displayName, rawValue: 2 },
      { memberId: aaravId, displayName: 'Aarav Mehta', rawValue: 1 },
      { memberId: meeraId, displayName: 'Meera Nair', rawValue: 2 },
      { memberId: rohanId, displayName: 'Rohan Kulkarni', rawValue: 1 },
    ]).splits;
    const exp2Id = generateId('exp');
    batch.set(doc(db, 'groups', tripId, 'expenses', exp2Id), {
      groupId: tripId,
      title: 'SUV Diesel & Mountain Permits',
      description: 'Shared by seating and luggage share across legs.',
      amountMinor: exp2Amount,
      currency: user.defaultCurrency,
      category: 'Transport',
      splitMethod: 'shares',
      paidByMemberId: aaravId,
      paidByName: 'Aarav Mehta',
      date: dateOffset(11),
      splits: exp2Splits,
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Expense 3 (Percentage split)
    const exp3Amount = 215000; // 2,150.00
    const exp3Splits = calculateExpenseSplits(exp3Amount, 'percentage', [
      { memberId: user.uid, displayName: user.displayName, rawValue: 2500 },
      { memberId: aaravId, displayName: 'Aarav Mehta', rawValue: 3500 },
      { memberId: meeraId, displayName: 'Meera Nair', rawValue: 2000 },
      { memberId: rohanId, displayName: 'Rohan Kulkarni', rawValue: 2000 },
    ]).splits;
    const exp3Id = generateId('exp');
    batch.set(doc(db, 'groups', tripId, 'expenses', exp3Id), {
      groupId: tripId,
      title: 'Leh Market Dinner & Supplies',
      description: 'Hotpot dinner plus snacks for Khardung La.',
      amountMinor: exp3Amount,
      currency: user.defaultCurrency,
      category: 'Food & Dining',
      splitMethod: 'percentage',
      paidByMemberId: meeraId,
      paidByName: 'Meera Nair',
      date: dateOffset(5),
      splits: exp3Splits,
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Group 2: Apartment 4B
    batch.set(doc(db, 'groups', homeId), {
      name: 'Indiranagar Flat 4B',
      description: 'Monthly rent, electricity, fiber broadband, and groceries.',
      type: 'Home',
      currency: user.defaultCurrency,
      coverKey: 'home',
      ownerId: user.uid,
      inviteCode: homeCode,
      memberIds: [user.uid],
      adminIds: [user.uid],
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'joinInvites', homeCode), {
      inviteCode: homeCode,
      groupId: homeId,
      groupName: 'Indiranagar Flat 4B',
      groupType: 'Home',
      createdByUid: user.uid,
      active: true,
      createdAt: serverTimestamp(),
    });

    const homeMembers = [
      { id: user.uid, userId: user.uid, name: user.displayName, email: user.email, role: 'admin', isPlaceholder: false },
      { id: ananyaId, userId: '', name: 'Ananya Verma', email: 'ananya@example.com', role: 'member', isPlaceholder: true },
    ];
    for (const m of homeMembers) {
      batch.set(doc(db, 'groups', homeId, 'members', m.id), {
        memberId: m.id,
        userId: m.userId,
        displayName: m.name.slice(0, 80),
        email: m.email.slice(0, 254),
        role: m.role,
        isPlaceholder: m.isPlaceholder,
        joinedAt: serverTimestamp(),
      });
    }

    // Unequal split expense
    const homeExpId = generateId('exp');
    const homeSplits = calculateExpenseSplits(3200000, 'unequal', [
      { memberId: user.uid, displayName: user.displayName, rawValue: 1800000 },
      { memberId: ananyaId, displayName: 'Ananya Verma', rawValue: 1400000 },
    ]).splits;
    batch.set(doc(db, 'groups', homeId, 'expenses', homeExpId), {
      groupId: homeId,
      title: 'Monthly Rent (Master + Guest)',
      description: 'Weighted split based on room size.',
      amountMinor: 3200000,
      currency: user.defaultCurrency,
      category: 'Utilities',
      splitMethod: 'unequal',
      paidByMemberId: user.uid,
      paidByName: user.displayName.slice(0, 80),
      date: dateOffset(2),
      splits: homeSplits,
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Pending settlement in Home group
    const stlKey = generateId('idem');
    batch.set(doc(db, 'groups', homeId, 'settlements', `stl_${stlKey}`), {
      groupId: homeId,
      fromMemberId: ananyaId,
      fromName: 'Ananya Verma',
      toMemberId: user.uid,
      toName: user.displayName.slice(0, 80),
      amountMinor: 500000,
      currency: user.defaultCurrency,
      status: 'pending',
      note: 'Partial rent transfer via UPI',
      idempotencyKey: stlKey,
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Audit entries
    batch.set(doc(db, 'groups', tripId, 'activities', generateId('act')), {
      groupId: tripId,
      actorUid: user.uid,
      actorName: user.displayName.slice(0, 80),
      actionType: 'group_created',
      summary: 'Initialized Ladakh Roadtrip sample group with 3 split expenses',
      entityId: tripId,
      amountMinor: 0,
      currency: user.defaultCurrency,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'groups', homeId, 'activities', generateId('act')), {
      groupId: homeId,
      actorUid: user.uid,
      actorName: user.displayName.slice(0, 80),
      actionType: 'group_created',
      summary: 'Initialized Indiranagar Flat 4B sample group with unequal rent split',
      entityId: homeId,
      amountMinor: 0,
      currency: user.defaultCurrency,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    financeCache.clearAll();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'groups');
  }
}
