import fs from 'fs';
import os from 'os';
import path from 'path';
import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listAuditEvents } from '@/server/audit/service';
import { openDatabase } from '@/server/db/connection';
import {
  IdempotencyConflictError,
  SimulatedTransactionFailureError,
  UnbalancedJournalError,
  ValidationDomainError,
} from '@/server/errors';
import { getLedgerSummary, listAccounts, listJournals, postJournal } from '@/server/ledger/service';
import { listPayments, simulatePayment } from '@/server/payments/service';
import { runReconciliation } from '@/server/reconciliation/service';

function createTempDbPath(): { dir: string; dbPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgercore-test-'));
  return { dir, dbPath: path.join(dir, 'test.db') };
}

function countRows(db: Database.Database, table: string): number {
  const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number };
  return row.cnt;
}

describe('LedgerCore SQLite financial core & transaction reliability', () => {
  let tempDir: string;
  let dbPath: string;
  let db: Database.Database;

  beforeEach(() => {
    const temp = createTempDbPath();
    tempDir = temp.dir;
    dbPath = temp.dbPath;
    db = openDatabase(dbPath);
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      // already closed in persistence test
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('seeds the 5 core USD accounts', () => {
    const accounts = listAccounts(db);
    expect(accounts.map((a) => a.name)).toEqual([
      'Cash',
      'Accounts Payable',
      'Equity',
      'Revenue',
      'Expense',
    ]);
  });

  it('posts a balanced owner investment journal ($1,000.00) and updates summary', () => {
    const { journal, correlationId } = postJournal(db, {
      reference: 'INV-001',
      description: 'Owner initial investment',
      lines: [
        { accountCode: '1000', side: 'DEBIT', amount: '1000.00' },
        { accountCode: '3000', side: 'CREDIT', amount: '1000.00' },
      ],
    });

    expect(journal.totalDebitCents).toBe(100000);
    expect(journal.totalCreditCents).toBe(100000);
    expect(journal.lines).toHaveLength(2);
    expect(countRows(db, 'journals')).toBe(1);
    expect(countRows(db, 'journal_lines')).toBe(2);

    const summary = getLedgerSummary(db);
    expect(summary.totalDebitCents).toBe(100000);
    expect(summary.totalCreditCents).toBe(100000);
    expect(summary.balanceDifferenceCents).toBe(0);

    const audits = listAuditEvents(db);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.correlationId).toBe(correlationId);
    expect(audits[0]?.eventType).toBe('JOURNAL_POSTED');
    expect(audits[0]?.outcome).toBe('COMMITTED');
  });

  it('rejects unbalanced journals with zero financial writes and records rejection audit', () => {
    expect(() =>
      postJournal(db, {
        reference: 'UNBAL-001',
        description: 'Unbalanced entry',
        lines: [
          { accountCode: '1000', side: 'DEBIT', amount: '100.00' },
          { accountCode: '3000', side: 'CREDIT', amount: '50.00' },
        ],
      }),
    ).toThrow(UnbalancedJournalError);

    expect(countRows(db, 'journals')).toBe(0);
    expect(countRows(db, 'journal_lines')).toBe(0);

    const audits = listAuditEvents(db);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.eventType).toBe('JOURNAL_REJECTED');
    expect(audits[0]?.outcome).toBe('REJECTED');
  });

  it('rejects unknown accounts and invalid monetary inputs with no financial writes', () => {
    expect(() =>
      postJournal(db, {
        reference: 'BAD-ACCT',
        description: 'Unknown account',
        lines: [
          { accountCode: '9999', side: 'DEBIT', amount: '10.00' },
          { accountCode: '3000', side: 'CREDIT', amount: '10.00' },
        ],
      }),
    ).toThrow(ValidationDomainError);

    expect(countRows(db, 'journals')).toBe(0);
    expect(countRows(db, 'journal_lines')).toBe(0);
  });

  it('enforces immutability triggers on posted journals, lines, and payments', () => {
    const res = simulatePayment(db, {
      amount: '150.00',
      reference: 'SVC-IMMUTABLE',
      idempotencyKey: 'idem-immutable-1',
    });

    expect(() =>
      db.prepare(`UPDATE journals SET description = 'tampered' WHERE id = ?`).run(res.journal.id),
    ).toThrow(/immutable/i);
    expect(() =>
      db.prepare(`DELETE FROM journal_lines WHERE journal_id = ?`).run(res.journal.id),
    ).toThrow(/cannot be deleted/i);
    expect(() =>
      db.prepare(`UPDATE payments SET amount_cents = 1 WHERE id = ?`).run(res.payment.id),
    ).toThrow(/immutable/i);
  });

  it('posts a simulated service payment ($150.00) atomically and handles equivalent replay', () => {
    const first = simulatePayment(db, {
      amount: '150.00',
      reference: 'Service Order #101',
      idempotencyKey: 'pay-key-101',
    });

    expect(first.idempotentReplay).toBe(false);
    expect(first.payment.amountCents).toBe(15000);
    expect(first.journal.lines[0]?.accountCode).toBe('1000');
    expect(first.journal.lines[0]?.debitCents).toBe(15000);
    expect(first.journal.lines[1]?.accountCode).toBe('4000');
    expect(first.journal.lines[1]?.creditCents).toBe(15000);
    expect(countRows(db, 'journals')).toBe(1);
    expect(countRows(db, 'payments')).toBe(1);

    const replay = simulatePayment(db, {
      amount: '150.00',
      reference: 'Service Order #101',
      idempotencyKey: 'pay-key-101',
    });

    expect(replay.idempotentReplay).toBe(true);
    expect(replay.payment.id).toBe(first.payment.id);
    expect(replay.journal.id).toBe(first.journal.id);
    expect(countRows(db, 'journals')).toBe(1);
    expect(countRows(db, 'payments')).toBe(1);

    const audits = listAuditEvents(db);
    expect(audits[0]?.eventType).toBe('IDEMPOTENT_REPLAY');
    expect(audits[0]?.outcome).toBe('REPLAYED');
  });

  it('rejects conflicting idempotency-key reuse without creating financial records', () => {
    simulatePayment(db, {
      amount: '150.00',
      reference: 'Service Order #202',
      idempotencyKey: 'pay-key-202',
    });

    expect(() =>
      simulatePayment(db, {
        amount: '200.00',
        reference: 'Service Order #202',
        idempotencyKey: 'pay-key-202',
      }),
    ).toThrow(IdempotencyConflictError);

    expect(countRows(db, 'journals')).toBe(1);
    expect(countRows(db, 'payments')).toBe(1);

    const audits = listAuditEvents(db);
    expect(audits[0]?.eventType).toBe('IDEMPOTENCY_CONFLICT');
    expect(audits[0]?.outcome).toBe('CONFLICT');
  });

  it('prevents concurrent duplicate effects across independent database connections', async () => {
    const conn1 = openDatabase(dbPath);
    const conn2 = openDatabase(dbPath);
    const conn3 = openDatabase(dbPath);

    try {
      const results = await Promise.all([
        Promise.resolve().then(() =>
          simulatePayment(conn1, {
            amount: '75.50',
            reference: 'Concurrent Service',
            idempotencyKey: 'concurrent-key-1',
          }),
        ),
        Promise.resolve().then(() =>
          simulatePayment(conn2, {
            amount: '75.50',
            reference: 'Concurrent Service',
            idempotencyKey: 'concurrent-key-1',
          }),
        ),
        Promise.resolve().then(() =>
          simulatePayment(conn3, {
            amount: '75.50',
            reference: 'Concurrent Service',
            idempotencyKey: 'concurrent-key-1',
          }),
        ),
      ]);

      const freshCount = results.filter((r) => !r.idempotentReplay).length;
      const replayCount = results.filter((r) => r.idempotentReplay).length;

      expect(freshCount).toBe(1);
      expect(replayCount).toBe(2);
      expect(countRows(db, 'payments')).toBe(1);
      expect(countRows(db, 'journals')).toBe(1);
      expect(countRows(db, 'journal_lines')).toBe(2);
      expect(getLedgerSummary(db).totalDebitCents).toBe(7550);
    } finally {
      conn1.close();
      conn2.close();
      conn3.close();
    }
  });

  it('rolls back all financial writes on injected failure after first line and allows safe retry', () => {
    expect(() =>
      simulatePayment(db, {
        amount: '325.00',
        reference: 'Rollback Test',
        idempotencyKey: 'rollback-key-1',
        simulateFailureAfterFirstLine: true,
      }),
    ).toThrow(SimulatedTransactionFailureError);

    expect(countRows(db, 'journals')).toBe(0);
    expect(countRows(db, 'journal_lines')).toBe(0);
    expect(countRows(db, 'payments')).toBe(0);

    const auditsAfterFailure = listAuditEvents(db);
    expect(auditsAfterFailure).toHaveLength(1);
    expect(auditsAfterFailure[0]?.eventType).toBe('PAYMENT_FAILED');
    expect(auditsAfterFailure[0]?.outcome).toBe('ROLLED_BACK');

    // Safe retry with same idempotency key succeeds once
    const retry = simulatePayment(db, {
      amount: '325.00',
      reference: 'Rollback Test',
      idempotencyKey: 'rollback-key-1',
      simulateFailureAfterFirstLine: false,
    });

    expect(retry.idempotentReplay).toBe(false);
    expect(retry.payment.amountCents).toBe(32500);
    expect(countRows(db, 'journals')).toBe(1);
    expect(countRows(db, 'journal_lines')).toBe(2);
    expect(countRows(db, 'payments')).toBe(1);

    const auditsAfterRetry = listAuditEvents(db);
    expect(auditsAfterRetry[0]?.eventType).toBe('PAYMENT_POSTED');
    expect(auditsAfterRetry[0]?.outcome).toBe('COMMITTED');
  });

  it('reconciles clean records as MATCHED and detects discrepancies in isolated fixture', () => {
    const p1 = simulatePayment(db, {
      amount: '150.00',
      reference: 'Clean Payment',
      idempotencyKey: 'recon-key-1',
    });

    const cleanReport = runReconciliation(db);
    expect(cleanReport.status).toBe('MATCHED');
    expect(cleanReport.matchedCount).toBe(1);
    expect(cleanReport.discrepancyCount).toBe(0);

    // Drop immutability trigger in this isolated fixture to simulate out-of-band DB corruption
    db.exec(`DROP TRIGGER trg_payments_no_update;`);
    db.prepare(`UPDATE payments SET amount_cents = 99999 WHERE id = ?`).run(p1.payment.id);

    const corruptedReport = runReconciliation(db);
    expect(corruptedReport.status).toBe('DISCREPANCY_FOUND');
    expect(corruptedReport.discrepancyCount).toBe(1);
    expect(corruptedReport.discrepancies[0]?.category).toBe('AMOUNT_MISMATCH');
  });

  it('persists committed records across database close and reopen', () => {
    simulatePayment(db, {
      amount: '420.75',
      reference: 'Restart Persistence',
      idempotencyKey: 'persist-key-1',
    });
    db.close();

    const reopened = openDatabase(dbPath);
    try {
      expect(listJournals(reopened)).toHaveLength(1);
      expect(listPayments(reopened)).toHaveLength(1);
      expect(getLedgerSummary(reopened).totalDebitCents).toBe(42075);
      expect(listAuditEvents(reopened)).toHaveLength(1);
    } finally {
      reopened.close();
    }
  });
});
