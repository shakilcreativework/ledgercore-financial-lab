export interface AccountDTO {
  id: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  normalBalance: 'DEBIT' | 'CREDIT';
}

export interface JournalLineDTO {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  lineNumber: number;
  debitCents: number;
  creditCents: number;
}

export interface JournalDTO {
  id: string;
  reference: string;
  description: string;
  sourceType: 'MANUAL' | 'PAYMENT';
  currency: 'USD';
  totalDebitCents: number;
  totalCreditCents: number;
  createdAt: string;
  lines: JournalLineDTO[];
}

export interface LedgerSummaryDTO {
  totalDebitCents: number;
  totalCreditCents: number;
  balanceDifferenceCents: number;
  journalCount: number;
  currency: 'USD';
}

export interface PaymentDTO {
  id: string;
  idempotencyKey: string;
  amountCents: number;
  currency: 'USD';
  reference: string;
  status: 'SUCCEEDED';
  journalId: string;
  createdAt: string;
}

export interface AuditEventDTO {
  id: string;
  correlationId: string;
  eventType: string;
  outcome: 'COMMITTED' | 'REJECTED' | 'REPLAYED' | 'CONFLICT' | 'ROLLED_BACK';
  requestReference: string | null;
  idempotencyKey: string | null;
  details: Record<string, unknown>;
  reason: string | null;
  createdAt: string;
}

export interface ReconciliationMatchDTO {
  paymentId: string;
  idempotencyKey: string;
  paymentReference: string;
  journalId: string;
  journalReference: string;
  amountCents: number;
  currency: string;
}

export interface ReconciliationDiscrepancyDTO {
  category: string;
  paymentId: string | null;
  journalId: string | null;
  message: string;
}

export interface ReconciliationReportDTO {
  status: 'MATCHED' | 'DISCREPANCY_FOUND';
  totalPayments: number;
  totalJournals: number;
  matchedCount: number;
  discrepancyCount: number;
  matches: ReconciliationMatchDTO[];
  discrepancies: ReconciliationDiscrepancyDTO[];
  checkedAt: string;
}
