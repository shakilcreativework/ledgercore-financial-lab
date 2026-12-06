import { describe, expect, it } from 'vitest';
import {
  formatCentsUsd,
  MAX_AGGREGATE_CENTS,
  MAX_TRANSACTION_CENTS,
  MonetaryValidationError,
  parseUsdToCents,
  safeAddCents,
  sumCents,
} from '@/lib/money';

describe('Exact USD integer-cent monetary arithmetic', () => {
  it('parses valid USD decimal strings without floating-point drift', () => {
    expect(parseUsdToCents('0.10')).toBe(10);
    expect(parseUsdToCents('0.20')).toBe(20);
    expect(parseUsdToCents('19.99')).toBe(1999);
    expect(parseUsdToCents('1000')).toBe(100000);
    expect(parseUsdToCents('150.5')).toBe(15050);
    expect(sumCents([parseUsdToCents('0.10'), parseUsdToCents('0.20')])).toBe(30);
    expect(formatCentsUsd(sumCents([10, 20, 1999]))).toBe('$20.29');
  });

  it('rejects negative, zero, >2 decimal places, non-numeric, and overflow inputs', () => {
    expect(() => parseUsdToCents('')).toThrow(MonetaryValidationError);
    expect(() => parseUsdToCents('0')).toThrow(MonetaryValidationError);
    expect(() => parseUsdToCents('0.00')).toThrow(MonetaryValidationError);
    expect(() => parseUsdToCents('-10.00')).toThrow(MonetaryValidationError);
    expect(() => parseUsdToCents('10.123')).toThrow(MonetaryValidationError);
    expect(() => parseUsdToCents('1,000.00')).toThrow(MonetaryValidationError);
    expect(() => parseUsdToCents('abc')).toThrow(MonetaryValidationError);
    expect(() => parseUsdToCents('1000000000.00')).toThrow(MonetaryValidationError);
    expect(parseUsdToCents('999999999.99')).toBe(MAX_TRANSACTION_CENTS);
  });

  it('protects against aggregate integer overflow', () => {
    expect(() => safeAddCents(MAX_AGGREGATE_CENTS, 1)).toThrow(MonetaryValidationError);
    expect(() => sumCents([MAX_AGGREGATE_CENTS, 100])).toThrow(MonetaryValidationError);
  });
});
