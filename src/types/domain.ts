export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export type GroupType =
  | 'Trip'
  | 'Home'
  | 'Family'
  | 'Friends'
  | 'Couple'
  | 'Office'
  | 'Custom';

export type CoverKey = 'trip' | 'home' | 'friends' | 'none';

export type ExpenseCategory =
  | 'Food & Dining'
  | 'Accommodation'
  | 'Transport'
  | 'Groceries'
  | 'Utilities'
  | 'Entertainment'
  | 'Shopping'
  | 'Healthcare'
  | 'Travel'
  | 'Other';

export type SplitMethod = 'equal' | 'unequal' | 'percentage' | 'shares';

export type SettlementStatus = 'pending' | 'confirmed' | 'cancelled';

export type ActivityActionType =
  | 'group_created'
  | 'member_added'
  | 'member_removed'
  | 'expense_created'
  | 'expense_updated'
  | 'expense_deleted'
  | 'settlement_created'
  | 'settlement_confirmed'
  | 'settlement_cancelled';

export type NotificationType =
  | 'invitation'
  | 'expense_created'
  | 'expense_updated'
  | 'settlement_created'
  | 'settlement_confirmed'
  | 'message'
  | 'reminder';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  defaultCurrency: CurrencyCode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroupRecord {
  id: string;
  name: string;
  description: string;
  type: GroupType;
  currency: CurrencyCode;
  coverKey: CoverKey;
  ownerId: string;
  inviteCode: string;
  memberIds: string[];
  adminIds: string[];
  archived: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GroupMemberRecord {
  id: string;
  memberId: string;
  userId: string;
  displayName: string;
  email: string;
  role: 'admin' | 'member';
  isPlaceholder: boolean;
  joinedAtMs: number;
}

export interface ExpenseSplitItem {
  memberId: string;
  displayName: string;
  amountMinor: number; // Always positive integer minor units
  value: number;       // Exact input value (e.g., percentage basis points, share count, or minor units)
}

export interface ExpenseRecord {
  id: string;
  groupId: string;
  title: string;
  description: string;
  amountMinor: number;
  currency: CurrencyCode;
  category: ExpenseCategory;
  splitMethod: SplitMethod;
  paidByMemberId: string;
  paidByName: string;
  date: string; // YYYY-MM-DD
  splits: ExpenseSplitItem[];
  createdByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SettlementRecord {
  id: string;
  groupId: string;
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  amountMinor: number;
  currency: CurrencyCode;
  status: SettlementStatus;
  note: string;
  idempotencyKey: string;
  createdByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ChatMessageRecord {
  id: string;
  groupId: string;
  senderUid: string;
  senderName: string;
  text: string;
  edited: boolean;
  deleted: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ActivityLogRecord {
  id: string;
  groupId: string;
  actorUid: string;
  actorName: string;
  actionType: ActivityActionType;
  summary: string;
  entityId: string;
  amountMinor: number;
  currency: CurrencyCode;
  createdAtMs: number;
}

export interface NotificationRecord {
  id: string;
  recipientUid: string;
  groupId: string;
  groupName: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  createdAtMs: number;
}

export interface JoinInviteRecord {
  inviteCode: string;
  groupId: string;
  groupName: string;
  groupType: GroupType;
  createdByUid: string;
  active: boolean;
}

export type NavRoute =
  | 'dashboard'
  | 'groups'
  | 'expenses'
  | 'balances'
  | 'settlements'
  | 'analytics'
  | 'messages'
  | 'notifications'
  | 'settings';
