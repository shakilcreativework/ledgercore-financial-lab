import type Database from 'better-sqlite3';

export type DiscrepancyCategory =
  | 'MISSING_JOURNAL'
  | 'DUPLICATE_JOURNAL_LINK'
  | 'AMOUNT_MISMATCH'
  | 'CURRENCY_MISMATCH'
  | 'UNBALANCED_JOURNAL'
  | 'ORPHAN_PAYMENT_JOURNAL';

export interface ReconciliationDiscrepancy {
  category: DiscrepancyCategory;
  paymentId: string | null;
  journalId: string | null;
  message: string;
}

export interface ReconciliationMatch {
  paymentId: string;
  idempotencyKey: string;
  paymentReference: string;
  journalId: string;
  journalReference: string;
  amountCents: number;
  currency: string;
}

export interface ReconciliationReport {
  status: 'MATCHED' | 'DISCREPANCY_FOUND';
  totalPayments: number;
  totalJournals: number;
  matchedCount: number;
  discrepancyCount: number;
  matches: ReconciliationMatch[];
  discrepancies: ReconciliationDiscrepancy[];
  checkedAt: string;
}

interface PaymentJoinRow {
  id: string;
  idempotency_key: string;
  amount_cents: number;
  currency: string;
  reference: string;
  journal_id: string;
}

interface JournalAggRow {
  id: string;
  reference: string;
  source_type: string;
  currency: string;
  total_debit_cents: number;
  total_credit_cents: number;
  line_count: number;
  line_debit_sum: number;
  line_credit_sum: number;
}

export function runReconciliation(db: Database.Database): ReconciliationReport {
  const payments = db
    .prepare(
      `
      SELECT id, idempotency_key, amount_cents, currency, reference, journal_id
      FROM payments
      WHERE status = 'SUCCEEDED'
      ORDER BY created_at DESC
    `,
    )
    .all() as PaymentJoinRow[];

  const journals = db
    .prepare(
      `
      SELECT
        j.id,
        j.reference,
        j.source_type,
        j.currency,
        j.total_debit_cents,
        j.total_credit_cents,
        COUNT(jl.id) AS line_count,
        COALESCE(SUM(jl.debit_cents), 0) AS line_debit_sum,
        COALESCE(SUM(jl.credit_cents), 0) AS line_credit_sum
      FROM journals j
      LEFT JOIN journal_lines jl ON jl.journal_id = j.id
      GROUP BY j.id
      ORDER BY j.created_at DESC
    `,
    )
    .all() as JournalAggRow[];

  const journalMap = new Map<string, JournalAggRow>();
  for (const j of journals) {
    journalMap.set(j.id, j);
  }

  const discrepancies: ReconciliationDiscrepancy[] = [];
  const matches: ReconciliationMatch[] = [];
  const journalUsageCount = new Map<string, number>();

  for (const p of payments) {
    journalUsageCount.set(p.journal_id, (journalUsageCount.get(p.journal_id) ?? 0) + 1);
  }

  for (const [journalId, count] of journalUsageCount.entries()) {
    if (count > 1) {
      discrepancies.push({
        category: 'DUPLICATE_JOURNAL_LINK',
        paymentId: null,
        journalId,
        message: `Journal ${journalId} is linked to ${count} separate payments.`,
      });
    }
  }

  for (const p of payments) {
    const j = journalMap.get(p.journal_id);
    if (!j) {
      discrepancies.push({
        category: 'MISSING_JOURNAL',
        paymentId: p.id,
        journalId: p.journal_id,
        message: `Payment ${p.id} references missing journal ${p.journal_id}.`,
      });
      continue;
    }

    let hasIssue = false;

    if (p.amount_cents !== j.total_debit_cents || p.amount_cents !== j.line_debit_sum) {
      hasIssue = true;
      discrepancies.push({
        category: 'AMOUNT_MISMATCH',
        paymentId: p.id,
        journalId: j.id,
        message: `Payment ${p.id} (${p.amount_cents} cents) does not match journal ${j.reference} (${j.line_debit_sum} cents).`,
      });
    }

    if (p.currency !== j.currency) {
      hasIssue = true;
      discrepancies.push({
        category: 'CURRENCY_MISMATCH',
        paymentId: p.id,
        journalId: j.id,
        message: `Currency mismatch: payment ${p.currency} vs journal ${j.currency}.`,
      });
    }

    if (!hasIssue && (journalUsageCount.get(p.journal_id) ?? 0) === 1) {
      matches.push({
        paymentId: p.id,
        idempotencyKey: p.idempotency_key,
        paymentReference: p.reference,
        journalId: j.id,
        journalReference: j.reference,
        amountCents: p.amount_cents,
        currency: p.currency,
      });
    }
  }

  const paymentJournalIds = new Set(payments.map((p) => p.journal_id));

  for (const j of journals) {
    if (
      j.line_count < 2 ||
      j.line_debit_sum !== j.line_credit_sum ||
      j.line_debit_sum !== j.total_debit_cents ||
      j.line_credit_sum !== j.total_credit_cents
    ) {
      discrepancies.push({
        category: 'UNBALANCED_JOURNAL',
        paymentId: null,
        journalId: j.id,
        message: `Journal ${j.reference} failed integrity check (lines=${j.line_count}, debits=${j.line_debit_sum}, credits=${j.line_credit_sum}).`,
      });
    }

    if (j.source_type === 'PAYMENT' && !paymentJournalIds.has(j.id)) {
      discrepancies.push({
        category: 'ORPHAN_PAYMENT_JOURNAL',
        paymentId: null,
        journalId: j.id,
        message: `Payment-sourced journal ${j.reference} has no matching payment record.`,
      });
    }
  }

  return {
    status: discrepancies.length === 0 ? 'MATCHED' : 'DISCREPANCY_FOUND',
    totalPayments: payments.length,
    totalJournals: journals.length,
    matchedCount: matches.length,
    discrepancyCount: discrepancies.length,
    matches,
    discrepancies,
    checkedAt: new Date().toISOString(),
  };
}
