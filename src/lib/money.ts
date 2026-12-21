import type { CurrencyCode } from '../types/domain.ts';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  name: string;
  minorUnits: number; // 2 for INR/USD/EUR/GBP
  locale: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee', minorUnits: 2, locale: 'en-IN' },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', minorUnits: 2, locale: 'en-US' },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', minorUnits: 2, locale: 'de-DE' },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', minorUnits: 2, locale: 'en-GB' },
};

export const CURRENCY_LIST: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP'];

/**
 * Parses a decimal string (e.g., "1200.50") into exact integer minor units (120050)
 * without using floating-point multiplication.
 */
export function parseAmountToMinor(input: string, currency: CurrencyCode = 'INR'): number {
  const cfg = CURRENCIES[currency];
  const cleaned = input.trim().replace(/[,\s]/g, '');
  if (!cleaned) {
    throw new Error('Amount is required.');
  }
  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    throw new Error('Enter a valid non-negative numeric amount.');
  }
  const [wholePart, fracPart = ''] = cleaned.split('.');
  if (fracPart.length > cfg.minorUnits) {
    throw new Error(`Maximum ${cfg.minorUnits} decimal places allowed for ${currency}.`);
  }
  const paddedFrac = fracPart.padEnd(cfg.minorUnits, '0');
  const multiplier = Math.pow(10, cfg.minorUnits);
  const whole = Number.parseInt(wholePart, 10);
  const frac = paddedFrac ? Number.parseInt(paddedFrac, 10) : 0;

  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(frac)) {
    throw new Error('Amount exceeds safe integer bounds.');
  }
  const total = whole * multiplier + frac;
  if (!Number.isSafeInteger(total) || total < 0 || total > 10_000_000_000) {
    throw new Error('Amount must be between 0 and 100,000,000.');
  }
  return total;
}

/**
 * Parses a percentage string (e.g., "33.33") into integer basis points (3333)
 * where 100% === 10000 basis points. Zero float drift.
 */
export function parsePercentageToBps(input: string): number {
  const cleaned = input.trim().replace(/%/g, '');
  if (!cleaned) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new Error('Percentage must be a number with up to 2 decimal places.');
  }
  const [wholePart, fracPart = ''] = cleaned.split('.');
  const bps = Number.parseInt(wholePart, 10) * 100 + Number.parseInt(fracPart.padEnd(2, '0'), 10);
  if (bps < 0 || bps > 10000) {
    throw new Error('Percentage must be between 0% and 100%.');
  }
  return bps;
}

/**
 * Formats integer minor units strictly using integer division and remainder.
 */
export function formatMinor(
  amountMinor: number,
  currency: CurrencyCode = 'INR',
  options?: { signed?: boolean; compact?: boolean },
): string {
  const cfg = CURRENCIES[currency];
  const safeMinor = Math.trunc(Number.isFinite(amountMinor) ? amountMinor : 0);
  const isNegative = safeMinor < 0;
  const absMinor = Math.abs(safeMinor);

  const scale = Math.pow(10, cfg.minorUnits);
  const whole = Math.floor(absMinor / scale);
  const frac = absMinor % scale;

  const formattedWhole = whole.toLocaleString(cfg.locale);
  const showDecimals = !options?.compact || frac !== 0;
  const fracStr = showDecimals ? `.${String(frac).padStart(cfg.minorUnits, '0')}` : '';

  const signPrefix = isNegative ? '-' : options?.signed && safeMinor > 0 ? '+' : '';
  return `${signPrefix}${cfg.symbol}${formattedWhole}${fracStr}`;
}

/**
 * Converts integer minor units to an editable decimal string (e.g. 125050 -> "1250.50").
 */
export function minorToInputString(amountMinor: number, currency: CurrencyCode = 'INR'): string {
  const cfg = CURRENCIES[currency];
  const absMinor = Math.abs(Math.trunc(amountMinor));
  const scale = Math.pow(10, cfg.minorUnits);
  const whole = Math.floor(absMinor / scale);
  const frac = absMinor % scale;
  return `${whole}.${String(frac).padStart(cfg.minorUnits, '0')}`;
}
