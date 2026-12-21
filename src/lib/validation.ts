import { z } from 'zod';

// Constraints synchronized with firebase-blueprint.json
export const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
export const INVITE_CODE_REGEX = /^[A-Z0-9]+$/;
export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const currencySchema = z.enum(['INR', 'USD', 'EUR', 'GBP']);

export const groupTypeSchema = z.enum([
  'Trip',
  'Home',
  'Family',
  'Friends',
  'Couple',
  'Office',
  'Custom',
]);

export const coverKeySchema = z.enum(['trip', 'home', 'friends', 'none']);

export const categorySchema = z.enum([
  'Food & Dining',
  'Accommodation',
  'Transport',
  'Groceries',
  'Utilities',
  'Entertainment',
  'Shopping',
  'Healthcare',
  'Travel',
  'Other',
]);

export const splitMethodSchema = z.enum(['equal', 'unequal', 'percentage', 'shares']);

export const groupFormSchema = z.object({
  name: z.string().trim().min(1, 'Group name is required.').max(80, 'Max 80 characters.'),
  description: z.string().trim().max(400, 'Max 400 characters.').default(''),
  type: groupTypeSchema,
  currency: currencySchema,
  coverKey: coverKeySchema,
});

export const memberFormSchema = z.object({
  displayName: z.string().trim().min(1, 'Name is required.').max(80, 'Max 80 characters.'),
  email: z
    .string()
    .trim()
    .max(254, 'Email is too long.')
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email address.'),
  role: z.enum(['admin', 'member']),
});

export const expenseInputSchema = z.object({
  groupId: z.string().min(1).max(128).regex(ID_REGEX),
  title: z.string().trim().min(1, 'Title is required.').max(120, 'Max 120 characters.'),
  description: z.string().trim().max(500, 'Max 500 characters.').default(''),
  amountMinor: z.number().int().positive('Amount must be greater than zero.').max(10_000_000_000),
  currency: currencySchema,
  category: categorySchema,
  splitMethod: splitMethodSchema,
  paidByMemberId: z.string().min(1).max(128).regex(ID_REGEX),
  date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD.'),
});

export const settlementInputSchema = z.object({
  groupId: z.string().min(1).max(128).regex(ID_REGEX),
  fromMemberId: z.string().min(1).max(128).regex(ID_REGEX),
  toMemberId: z.string().min(1).max(128).regex(ID_REGEX),
  amountMinor: z.number().int().positive('Amount must be positive.').max(10_000_000_000),
  currency: currencySchema,
  note: z.string().trim().max(300, 'Max 300 characters.').default(''),
  idempotencyKey: z.string().min(8).max(128).regex(ID_REGEX),
}).refine((data) => data.fromMemberId !== data.toMemberId, {
  message: 'Payer and recipient must be different members.',
  path: ['toMemberId'],
});

export const chatMessageSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty.').max(2000, 'Max 2,000 characters.'),
});

export const inviteCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(6, 'Invite code must be at least 6 characters.')
  .max(24, 'Invite code is too long.')
  .regex(INVITE_CODE_REGEX, 'Use letters and numbers only.');

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(1, 'Display name is required.').max(100, 'Max 100 characters.'),
  defaultCurrency: currencySchema,
});
