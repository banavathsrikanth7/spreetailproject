import type { ExpenseRecord, GroupRecord, SettlementRecord } from '../types/domain.ts';
import { minorToInputString } from './money.ts';

/**
 * Neutralizes CSV spreadsheet formula injection (=, +, -, @, tab, CR).
 */
function csvCell(value: string | number): string {
  const raw = String(value ?? '');
  const trimmedStart = raw.replace(/^\s+/, '');
  const safe = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportExpensesCsv(
  expenses: ExpenseRecord[],
  groupsById: Map<string, GroupRecord>,
): void {
  const header = [
    'Date',
    'Group',
    'Title',
    'Category',
    'Split Method',
    'Paid By',
    'Currency',
    'Amount',
    'Allocations',
    'Description',
  ];

  const rows = expenses.map((e) => {
    const groupName = groupsById.get(e.groupId)?.name ?? e.groupId;
    const allocations = e.splits
      .map((s) => `${s.displayName}: ${minorToInputString(s.amountMinor, e.currency)}`)
      .join(' | ');
    return [
      csvCell(e.date),
      csvCell(groupName),
      csvCell(e.title),
      csvCell(e.category),
      csvCell(e.splitMethod),
      csvCell(e.paidByName),
      csvCell(e.currency),
      csvCell(minorToInputString(e.amountMinor, e.currency)),
      csvCell(allocations),
      csvCell(e.description),
    ].join(',');
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadCsv(`spreetail-expenses-${dateStamp}.csv`, [header.join(','), ...rows].join('\n'));
}

export function exportSettlementsCsv(
  settlements: SettlementRecord[],
  groupsById: Map<string, GroupRecord>,
): void {
  const header = [
    'Created Date',
    'Group',
    'From',
    'To',
    'Currency',
    'Amount',
    'Status',
    'Note',
    'Idempotency Key',
  ];

  const rows = settlements.map((s) => {
    const groupName = groupsById.get(s.groupId)?.name ?? s.groupId;
    const date = s.createdAtMs ? new Date(s.createdAtMs).toISOString().slice(0, 10) : '';
    return [
      csvCell(date),
      csvCell(groupName),
      csvCell(s.fromName),
      csvCell(s.toName),
      csvCell(s.currency),
      csvCell(minorToInputString(s.amountMinor, s.currency)),
      csvCell(s.status),
      csvCell(s.note),
      csvCell(s.idempotencyKey),
    ].join(',');
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadCsv(`spreetail-settlements-${dateStamp}.csv`, [header.join(','), ...rows].join('\n'));
}
