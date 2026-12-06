/**
 * Monetary utilities for exact USD integer-cent arithmetic.
 * No floating-point multiplication or division is used for currency values.
 */

export const MAX_TRANSACTION_CENTS = 99_999_999_999; // $999,999,999.99
export const MAX_AGGREGATE_CENTS = Number.MAX_SAFE_INTEGER; // 9,007,199,254,740,991 cents

const DECIMAL_USD_PATTERN = /^\d+(?:\.(\d{1,2}))?$/;

export class MonetaryValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MonetaryValidationError';
  }
}

/**
 * Parses a positive USD decimal string or integer/number string (e.g., "150", "150.5", "1000.00")
 * into exact integer cents without floating-point arithmetic.
 */
export function parseUsdToCents(input: string | number): number {
  const raw = typeof input === 'number' ? String(input) : input;
  const trimmed = raw.trim();

  if (!trimmed) {
    throw new MonetaryValidationError('Amount is required.');
  }

  if (trimmed.startsWith('-')) {
    throw new MonetaryValidationError('Amount must be positive.');
  }

  if (typeof input === 'number' && !Number.isFinite(input)) {
    throw new MonetaryValidationError('Amount must be a finite number.');
  }

  const match = DECIMAL_USD_PATTERN.exec(trimmed);
  if (!match) {
    throw new MonetaryValidationError(
      'Amount must be a valid non-negative USD value with at most 2 decimal places.',
    );
  }

  const [wholePart, fracPart = ''] = trimmed.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const combinedStr = `${wholePart}${paddedFrac}`;

  // Use BigInt first to check bounds safely before converting to Number
  const bigCents = BigInt(combinedStr);
  if (bigCents <= 0n) {
    throw new MonetaryValidationError('Amount must be greater than zero.');
  }
  if (bigCents > BigInt(MAX_TRANSACTION_CENTS)) {
    throw new MonetaryValidationError(
      `Amount exceeds maximum allowed transaction limit ($999,999,999.99).`,
    );
  }

  return Number(bigCents);
}

/**
 * Validates that a value is a safe, positive integer cent amount within transaction bounds.
 */
export function assertValidPositiveCents(cents: number, label = 'Amount'): number {
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_TRANSACTION_CENTS) {
    throw new MonetaryValidationError(
      `${label} must be a positive integer cent amount within safe bounds.`,
    );
  }
  return cents;
}

/**
 * Safely adds two integer cent values with safe-integer overflow protection.
 */
export function safeAddCents(a: number, b: number): number {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) {
    throw new MonetaryValidationError('Cannot add non-integer cent values.');
  }
  const sum = BigInt(a) + BigInt(b);
  if (sum > BigInt(MAX_AGGREGATE_CENTS) || sum < BigInt(-MAX_AGGREGATE_CENTS)) {
    throw new MonetaryValidationError('Aggregate monetary sum exceeds safe integer bounds.');
  }
  return Number(sum);
}

/**
 * Sums an array of integer cent amounts with overflow protection.
 */
export function sumCents(values: readonly number[]): number {
  let acc = 0n;
  for (const v of values) {
    if (!Number.isSafeInteger(v)) {
      throw new MonetaryValidationError('Cannot sum non-integer cent values.');
    }
    acc += BigInt(v);
    if (acc > BigInt(MAX_AGGREGATE_CENTS) || acc < BigInt(-MAX_AGGREGATE_CENTS)) {
      throw new MonetaryValidationError('Aggregate monetary sum exceeds safe integer bounds.');
    }
  }
  return Number(acc);
}

/**
 * Formats integer cents as a USD currency string (e.g., 15000 -> "$150.00").
 */
export function formatCentsUsd(cents: number): string {
  const safe = Number.isSafeInteger(cents) ? cents : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const dollars = Math.floor(abs / 100);
  const remainder = abs % 100;
  const formattedDollars = dollars.toLocaleString('en-US');
  const formattedCents = String(remainder).padStart(2, '0');
  return `${negative ? '-' : ''}$${formattedDollars}.${formattedCents}`;
}
