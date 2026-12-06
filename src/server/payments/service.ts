import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { assertValidPositiveCents, parseUsdToCents } from '@/lib/money';
import { recordAuditEvent } from '@/server/audit/service';
import {
  IdempotencyConflictError,
  SimulatedTransactionFailureError,
  ValidationDomainError,
} from '@/server/errors';
import { getJournalById, type JournalRecord } from '@/server/ledger/service';

export interface SimulatePaymentInput {
  amount: string | number;
  reference: string;
  idempotencyKey: string;
  simulateFailureAfterFirstLine?: boolean;
}

export interface PaymentRecord {
  id: string;
  idempotencyKey: string;
  amountCents: number;
  currency: 'USD';
  reference: string;
  status: 'SUCCEEDED';
  journalId: string;
  createdAt: string;
}

export interface SimulatePaymentResult {
  payment: PaymentRecord;
  journal: JournalRecord;
  idempotentReplay: boolean;
  correlationId: string;
}

interface RawPaymentRow {
  id: string;
  idempotency_key: string;
  request_hash: string;
  amount_cents: number;
  currency: 'USD';
  reference: string;
  status: 'SUCCEEDED';
  journal_id: string;
  created_at: string;
}

function computeRequestHash(amountCents: number, reference: string): string {
  const canonical = JSON.stringify({
    amountCents,
    currency: 'USD',
    reference,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function mapPaymentRow(row: RawPaymentRow): PaymentRecord {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    amountCents: row.amount_cents,
    currency: row.currency,
    reference: row.reference,
    status: row.status,
    journalId: row.journal_id,
    createdAt: row.created_at,
  };
}

export function simulatePayment(
  db: Database.Database,
  input: SimulatePaymentInput,
  correlationId = crypto.randomUUID(),
): SimulatePaymentResult {
  const reference = input.reference.trim();
  const idempotencyKey = input.idempotencyKey.trim();

  if (reference.length < 2) {
    throw new ValidationDomainError('Payment reference must be at least 2 characters.');
  }
  if (idempotencyKey.length < 4) {
    throw new ValidationDomainError('Idempotency key must be at least 4 characters.');
  }

  const amountCents =
    typeof input.amount === 'number'
      ? assertValidPositiveCents(input.amount, 'Payment amount')
      : parseUsdToCents(input.amount);

  const requestHash = computeRequestHash(amountCents, reference);

  try {
    let replayResult: SimulatePaymentResult | null = null;
    let createdPaymentId: string | null = null;
    let createdJournalId: string | null = null;

    const tx = db.transaction(() => {
      const existing = db
        .prepare(
          `
          SELECT id, idempotency_key, request_hash, amount_cents, currency,
                 reference, status, journal_id, created_at
          FROM payments
          WHERE idempotency_key = ?
        `,
        )
        .get(idempotencyKey) as RawPaymentRow | undefined;

      if (existing) {
        if (existing.request_hash !== requestHash) {
          throw new IdempotencyConflictError(idempotencyKey);
        }

        const existingJournal = getJournalById(db, existing.journal_id);
        if (!existingJournal) {
          throw new Error(`Linked journal ${existing.journal_id} not found for payment.`);
        }

        recordAuditEvent(db, {
          correlationId,
          eventType: 'IDEMPOTENT_REPLAY',
          outcome: 'REPLAYED',
          requestReference: reference,
          idempotencyKey,
          details: {
            paymentId: existing.id,
            journalId: existing.journal_id,
            amountCents: existing.amount_cents,
          },
        });

        replayResult = {
          payment: mapPaymentRow(existing),
          journal: existingJournal,
          idempotentReplay: true,
          correlationId,
        };
        return;
      }

      const cashAcct = db.prepare(`SELECT id FROM accounts WHERE code = '1000'`).get() as
        | { id: string }
        | undefined;
      const revAcct = db.prepare(`SELECT id FROM accounts WHERE code = '4000'`).get() as
        | { id: string }
        | undefined;

      if (!cashAcct || !revAcct) {
        throw new Error('Required Cash (1000) or Revenue (4000) account is missing.');
      }

      const paymentId = crypto.randomUUID();
      const journalId = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      const journalRef = `PAY-${paymentId.slice(0, 8).toUpperCase()}`;

      db.prepare(
        `
        INSERT INTO journals (
          id, reference, description, source_type, currency,
          total_debit_cents, total_credit_cents, created_at
        ) VALUES (
          @id, @reference, @description, 'PAYMENT', 'USD',
          @totalDebitCents, @totalCreditCents, @createdAt
        )
      `,
      ).run({
        id: journalId,
        reference: journalRef,
        description: `Service payment: ${reference}`,
        totalDebitCents: amountCents,
        totalCreditCents: amountCents,
        createdAt,
      });

      const insertLineStmt = db.prepare(`
        INSERT INTO journal_lines (
          id, journal_id, account_id, line_number, debit_cents, credit_cents
        ) VALUES (
          @id, @journalId, @accountId, @lineNumber, @debitCents, @creditCents
        )
      `);

      // Line 1: Cash Debit
      insertLineStmt.run({
        id: crypto.randomUUID(),
        journalId,
        accountId: cashAcct.id,
        lineNumber: 1,
        debitCents: amountCents,
        creditCents: 0,
      });

      if (input.simulateFailureAfterFirstLine) {
        throw new SimulatedTransactionFailureError();
      }

      // Line 2: Revenue Credit
      insertLineStmt.run({
        id: crypto.randomUUID(),
        journalId,
        accountId: revAcct.id,
        lineNumber: 2,
        debitCents: 0,
        creditCents: amountCents,
      });

      db.prepare(
        `
        INSERT INTO payments (
          id, idempotency_key, request_hash, amount_cents, currency,
          reference, status, journal_id, created_at
        ) VALUES (
          @id, @idempotencyKey, @requestHash, @amountCents, 'USD',
          @reference, 'SUCCEEDED', @journalId, @createdAt
        )
      `,
      ).run({
        id: paymentId,
        idempotencyKey,
        requestHash,
        amountCents,
        reference,
        journalId,
        createdAt,
      });

      recordAuditEvent(db, {
        correlationId,
        eventType: 'PAYMENT_POSTED',
        outcome: 'COMMITTED',
        requestReference: reference,
        idempotencyKey,
        details: {
          paymentId,
          journalId,
          amountCents,
        },
      });

      createdPaymentId = paymentId;
      createdJournalId = journalId;
    });

    tx.immediate();

    if (replayResult) {
      return replayResult;
    }

    if (!createdPaymentId || !createdJournalId) {
      throw new Error('Payment transaction completed without creating records.');
    }

    const paymentRow = db
      .prepare(
        `
        SELECT id, idempotency_key, request_hash, amount_cents, currency,
               reference, status, journal_id, created_at
        FROM payments WHERE id = ?
      `,
      )
      .get(createdPaymentId) as RawPaymentRow;
    const journal = getJournalById(db, createdJournalId);
    if (!journal) {
      throw new Error('Committed payment journal could not be reloaded.');
    }

    return {
      payment: mapPaymentRow(paymentRow),
      journal,
      idempotentReplay: false,
      correlationId,
    };
  } catch (err) {
    if (err instanceof SimulatedTransactionFailureError) {
      recordAuditEvent(db, {
        correlationId,
        eventType: 'PAYMENT_FAILED',
        outcome: 'ROLLED_BACK',
        requestReference: reference,
        idempotencyKey,
        reason: err.message,
        details: { amountCents, simulatedFailure: true },
      });
      throw err;
    }

    if (err instanceof IdempotencyConflictError) {
      recordAuditEvent(db, {
        correlationId,
        eventType: 'IDEMPOTENCY_CONFLICT',
        outcome: 'CONFLICT',
        requestReference: reference,
        idempotencyKey,
        reason: err.message,
        details: { amountCents },
      });
      throw err;
    }

    recordAuditEvent(db, {
      correlationId,
      eventType: 'PAYMENT_ERROR',
      outcome: 'REJECTED',
      requestReference: reference,
      idempotencyKey,
      reason: err instanceof Error ? err.message : 'Unexpected payment error.',
      details: { amountCents },
    });
    throw err;
  }
}

export function listPayments(db: Database.Database, limit = 50): PaymentRecord[] {
  const rows = db
    .prepare(
      `
      SELECT id, idempotency_key, request_hash, amount_cents, currency,
             reference, status, journal_id, created_at
      FROM payments
      ORDER BY created_at DESC, rowid DESC
      LIMIT ?
    `,
    )
    .all(limit) as RawPaymentRow[];

  return rows.map(mapPaymentRow);
}
