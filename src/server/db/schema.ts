import type Database from 'better-sqlite3';

export function initializeSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
      normal_balance TEXT NOT NULL CHECK (normal_balance IN ('DEBIT', 'CREDIT')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS journals (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      source_type TEXT NOT NULL CHECK (source_type IN ('MANUAL', 'PAYMENT')),
      currency TEXT NOT NULL CHECK (currency = 'USD'),
      total_debit_cents INTEGER NOT NULL CHECK (total_debit_cents > 0),
      total_credit_cents INTEGER NOT NULL CHECK (total_credit_cents > 0),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS journal_lines (
      id TEXT PRIMARY KEY,
      journal_id TEXT NOT NULL REFERENCES journals(id) ON DELETE RESTRICT,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
      line_number INTEGER NOT NULL CHECK (line_number >= 1),
      debit_cents INTEGER NOT NULL CHECK (debit_cents >= 0),
      credit_cents INTEGER NOT NULL CHECK (credit_cents >= 0),
      CHECK ((debit_cents > 0 AND credit_cents = 0) OR (credit_cents > 0 AND debit_cents = 0)),
      UNIQUE (journal_id, line_number)
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL UNIQUE,
      request_hash TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      currency TEXT NOT NULL CHECK (currency = 'USD'),
      reference TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('SUCCEEDED')),
      journal_id TEXT NOT NULL UNIQUE REFERENCES journals(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      correlation_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      outcome TEXT NOT NULL CHECK (outcome IN ('COMMITTED', 'REJECTED', 'REPLAYED', 'CONFLICT', 'ROLLED_BACK')),
      request_reference TEXT,
      idempotency_key TEXT,
      details_json TEXT NOT NULL,
      reason TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_journal_lines_journal_id ON journal_lines(journal_id);
    CREATE INDEX IF NOT EXISTS idx_payments_journal_id ON payments(journal_id);
    CREATE INDEX IF NOT EXISTS idx_audit_events_created_at ON audit_events(created_at DESC);

    -- Immutability guards for posted financial records
    CREATE TRIGGER IF NOT EXISTS trg_journals_no_update
    BEFORE UPDATE ON journals
    BEGIN
      SELECT RAISE(ABORT, 'Posted journals are immutable.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_journals_no_delete
    BEFORE DELETE ON journals
    BEGIN
      SELECT RAISE(ABORT, 'Posted journals cannot be deleted.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_journal_lines_no_update
    BEFORE UPDATE ON journal_lines
    BEGIN
      SELECT RAISE(ABORT, 'Posted journal lines are immutable.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_journal_lines_no_delete
    BEFORE DELETE ON journal_lines
    BEGIN
      SELECT RAISE(ABORT, 'Posted journal lines cannot be deleted.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_payments_no_update
    BEFORE UPDATE ON payments
    BEGIN
      SELECT RAISE(ABORT, 'Committed payments are immutable.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_payments_no_delete
    BEFORE DELETE ON payments
    BEGIN
      SELECT RAISE(ABORT, 'Committed payments cannot be deleted.');
    END;
  `);
}
