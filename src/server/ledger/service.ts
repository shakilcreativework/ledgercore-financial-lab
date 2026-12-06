import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { assertValidPositiveCents, parseUsdToCents, sumCents } from '@/lib/money';
import { recordAuditEvent } from '@/server/audit/service';
import {
  DuplicateReferenceError,
  UnbalancedJournalError,
  ValidationDomainError,
} from '@/server/errors';

export interface AccountRecord {
  id: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  normalBalance: 'DEBIT' | 'CREDIT';
}

export interface JournalLineOutput {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  lineNumber: number;
  debitCents: number;
  creditCents: number;
}

export interface JournalRecord {
  id: string;
  reference: string;
  description: string;
  sourceType: 'MANUAL' | 'PAYMENT';
  currency: 'USD';
  totalDebitCents: number;
  totalCreditCents: number;
  createdAt: string;
  lines: JournalLineOutput[];
}

export interface LedgerSummary {
  totalDebitCents: number;
  totalCreditCents: number;
  balanceDifferenceCents: number;
  journalCount: number;
  currency: 'USD';
}

export interface PostJournalLineInput {
  accountCode: string;
  side: 'DEBIT' | 'CREDIT';
  amount: string | number;
}

export interface PostJournalInput {
  reference: string;
  description: string;
  lines: PostJournalLineInput[];
}

export function listAccounts(db: Database.Database): AccountRecord[] {
  return db
    .prepare(
      `SELECT id, code, name, type, normal_balance AS normalBalance FROM accounts ORDER BY code ASC`,
    )
    .all() as AccountRecord[];
}

function resolveAccountByCode(db: Database.Database, code: string): AccountRecord {
  const row = db
    .prepare(
      `SELECT id, code, name, type, normal_balance AS normalBalance FROM accounts WHERE code = ?`,
    )
    .get(code.trim()) as AccountRecord | undefined;

  if (!row) {
    throw new ValidationDomainError(`Unknown account code "${code}".`, 'UNKNOWN_ACCOUNT');
  }
  return row;
}

export function postJournal(
  db: Database.Database,
  input: PostJournalInput,
  correlationId = crypto.randomUUID(),
): { journal: JournalRecord; correlationId: string } {
  const reference = input.reference.trim();
  const description = input.description.trim();

  try {
    if (reference.length < 2) {
      throw new ValidationDomainError('Journal reference must be at least 2 characters.');
    }
    if (description.length < 2) {
      throw new ValidationDomainError('Journal description must be at least 2 characters.');
    }
    if (!Array.isArray(input.lines) || input.lines.length < 2) {
      throw new ValidationDomainError('A journal requires at least two lines.');
    }

    const resolvedLines = input.lines.map((line, index) => {
      const account = resolveAccountByCode(db, line.accountCode);
      if (line.side !== 'DEBIT' && line.side !== 'CREDIT') {
        throw new ValidationDomainError(`Line ${index + 1} must specify DEBIT or CREDIT.`);
      }
      const cents =
        typeof line.amount === 'number'
          ? assertValidPositiveCents(line.amount, `Line ${index + 1} amount`)
          : parseUsdToCents(line.amount);

      return {
        account,
        lineNumber: index + 1,
        debitCents: line.side === 'DEBIT' ? cents : 0,
        creditCents: line.side === 'CREDIT' ? cents : 0,
      };
    });

    const totalDebitCents = sumCents(resolvedLines.map((l) => l.debitCents));
    const totalCreditCents = sumCents(resolvedLines.map((l) => l.creditCents));

    if (totalDebitCents <= 0 || totalDebitCents !== totalCreditCents) {
      throw new UnbalancedJournalError(totalDebitCents, totalCreditCents);
    }

    const journalId = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    const insertTx = db.transaction(() => {
      const existing = db.prepare(`SELECT id FROM journals WHERE reference = ?`).get(reference);
      if (existing) {
        throw new DuplicateReferenceError(reference);
      }

      db.prepare(
        `
        INSERT INTO journals (
          id, reference, description, source_type, currency,
          total_debit_cents, total_credit_cents, created_at
        ) VALUES (
          @id, @reference, @description, 'MANUAL', 'USD',
          @totalDebitCents, @totalCreditCents, @createdAt
        )
      `,
      ).run({
        id: journalId,
        reference,
        description,
        totalDebitCents,
        totalCreditCents,
        createdAt,
      });

      const insertLineStmt = db.prepare(`
        INSERT INTO journal_lines (
          id, journal_id, account_id, line_number, debit_cents, credit_cents
        ) VALUES (
          @id, @journalId, @accountId, @lineNumber, @debitCents, @creditCents
        )
      `);

      for (const line of resolvedLines) {
        insertLineStmt.run({
          id: crypto.randomUUID(),
          journalId,
          accountId: line.account.id,
          lineNumber: line.lineNumber,
          debitCents: line.debitCents,
          creditCents: line.creditCents,
        });
      }

      recordAuditEvent(db, {
        correlationId,
        eventType: 'JOURNAL_POSTED',
        outcome: 'COMMITTED',
        requestReference: reference,
        details: {
          journalId,
          totalDebitCents,
          totalCreditCents,
          lineCount: resolvedLines.length,
        },
      });
    });

    insertTx.immediate();

    const journal = getJournalById(db, journalId);
    if (!journal) {
      throw new Error('Posted journal could not be reloaded.');
    }

    return { journal, correlationId };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Journal posting rejected.';
    recordAuditEvent(db, {
      correlationId,
      eventType: 'JOURNAL_REJECTED',
      outcome: 'REJECTED',
      requestReference: reference || null,
      reason,
      details: { lineCount: Array.isArray(input.lines) ? input.lines.length : 0 },
    });
    throw err;
  }
}

export function getJournalById(db: Database.Database, journalId: string): JournalRecord | null {
  const row = db
    .prepare(
      `
      SELECT id, reference, description, source_type AS sourceType, currency,
             total_debit_cents AS totalDebitCents, total_credit_cents AS totalCreditCents,
             created_at AS createdAt
      FROM journals
      WHERE id = ?
    `,
    )
    .get(journalId) as Omit<JournalRecord, 'lines'> | undefined;

  if (!row) return null;

  const lines = db
    .prepare(
      `
      SELECT jl.id, jl.account_id AS accountId, a.code AS accountCode, a.name AS accountName,
             jl.line_number AS lineNumber, jl.debit_cents AS debitCents, jl.credit_cents AS creditCents
      FROM journal_lines jl
      JOIN accounts a ON a.id = jl.account_id
      WHERE jl.journal_id = ?
      ORDER BY jl.line_number ASC
    `,
    )
    .all(journalId) as JournalLineOutput[];

  return { ...row, lines };
}

export function listJournals(db: Database.Database, limit = 50): JournalRecord[] {
  const headers = db
    .prepare(
      `
      SELECT id, reference, description, source_type AS sourceType, currency,
             total_debit_cents AS totalDebitCents, total_credit_cents AS totalCreditCents,
             created_at AS createdAt
      FROM journals
      ORDER BY created_at DESC, rowid DESC
      LIMIT ?
    `,
    )
    .all(limit) as Omit<JournalRecord, 'lines'>[];

  const lineStmt = db.prepare(`
    SELECT jl.id, jl.account_id AS accountId, a.code AS accountCode, a.name AS accountName,
           jl.line_number AS lineNumber, jl.debit_cents AS debitCents, jl.credit_cents AS creditCents
    FROM journal_lines jl
    JOIN accounts a ON a.id = jl.account_id
    WHERE jl.journal_id = ?
    ORDER BY jl.line_number ASC
  `);

  return headers.map((header) => ({
    ...header,
    lines: lineStmt.all(header.id) as JournalLineOutput[],
  }));
}

export function getLedgerSummary(db: Database.Database): LedgerSummary {
  const lines = db
    .prepare(`SELECT debit_cents AS debitCents, credit_cents AS creditCents FROM journal_lines`)
    .all() as { debitCents: number; creditCents: number }[];

  const totalDebitCents = sumCents(lines.map((l) => l.debitCents));
  const totalCreditCents = sumCents(lines.map((l) => l.creditCents));
  const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM journals`).get() as { cnt: number };

  return {
    totalDebitCents,
    totalCreditCents,
    balanceDifferenceCents: totalDebitCents - totalCreditCents,
    journalCount: countRow.cnt,
    currency: 'USD',
  };
}
