# LedgerCore — Technical Learning Notes

> **Provenance:** This document summarizes the implemented architecture and verified behavior of the **independent AI-assisted LedgerCore practice demonstration**. It describes observed implementation mechanisms and verified test results rather than claiming personally authored assignment code.

---

## 1. Double-Entry Accounting Architecture

- Every financial event is recorded as an immutable `journals` header paired with two or more `journal_lines` rows referencing the seeded chart of accounts (`1000 Cash`, `2000 Accounts Payable`, `3000 Equity`, `4000 Revenue`, `5000 Expense`).
- **Authoritative Enforcement:** Row-level SQLite `CHECK` constraints enforce that each line has strictly one positive side (`debit_cents > 0 AND credit_cents = 0` or vice versa), while `postJournal` in `src/server/ledger/service.ts` enforces cross-row equality (`totalDebitCents === totalCreditCents`) before opening the write transaction.
- **Immutability:** SQLite `BEFORE UPDATE` and `BEFORE DELETE` triggers on `journals`, `journal_lines`, and `payments` prevent post-commit mutation, preserving an append-only ledger.

## 2. Database Atomicity & ACID Principles

- Multi-table writes (`journals`, `journal_lines`, `payments`, and `COMMITTED` `audit_events`) execute inside `better-sqlite3` `db.transaction(...).immediate()` (`BEGIN IMMEDIATE`).
- Acquiring the SQLite write lock at transaction start prevents mid-transaction `SQLITE_BUSY` upgrade deadlocks under concurrent writes.
- **Controlled Rollback:** Injecting `SimulatedTransactionFailureError` after inserting the `journals` header and Cash debit line triggers an automatic SQLite `ROLLBACK`, leaving zero partial journals, lines, or payments.

## 3. Payment Idempotency & Duplicate Prevention

- Each payment request carries a client-supplied `idempotencyKey` (`UNIQUE` column on `payments`) and a server-computed SHA-256 `request_hash` over `{ amountCents, currency: 'USD', reference }`.
- **Equivalent Retry:** Matching `idempotency_key` + matching `request_hash` returns the original payment and journal (`HTTP 200`, `idempotentReplay: true`) and logs `IDEMPOTENT_REPLAY`.
- **Conflicting Reuse:** Matching `idempotency_key` + differing `request_hash` throws `IdempotencyConflictError` (`HTTP 409`) with zero financial writes and logs `IDEMPOTENCY_CONFLICT`.
- **Multi-Threaded Concurrency:** Verified with 4 OS `worker_threads` synchronized at a `SharedArrayBuffer` barrier: `BEGIN IMMEDIATE` serializes writers so the first thread commits and the remaining 3 observe the committed row and return idempotent replays.

## 4. Financial Reconciliation & Audit Trails

- **Reconciliation vs. Ledger Balance:** A balanced ledger (`sum(debits) === sum(credits)`) does not prove payment integrity. `runReconciliation` in `src/server/reconciliation/service.ts` independently verifies 1:1 `payments` ↔ `journals` links, amount and currency equality, duplicate links, orphan payment journals, and per-journal line sums.
- **Audit Trail:** Success events (`JOURNAL_POSTED`, `PAYMENT_POSTED`) commit atomically with financial rows. Rejections, conflicts, replays, and post-rollback failures (`PAYMENT_FAILED` with outcome `ROLLED_BACK`) are recorded separately with a UUID `correlationId` so failed attempts remain traceable without polluting rolled-back transactions.

## 5. Exact Monetary Calculations

- All monetary values are stored and summed as integer USD cents in `src/lib/money.ts`.
- Decimal inputs are parsed via `/^\d+(?:\.(\d{1,2}))?$/` and `BigInt` scaling rather than `parseFloat`, eliminating binary floating-point rounding drift (e.g., `0.10 + 0.20 === 0.30` → `30` cents).
- Per-transaction bounds (`$999,999,999.99`) and `Number.MAX_SAFE_INTEGER` aggregate checks guard against silent integer overflow.

## 6. Verified Demonstration Results

- **Automated Suites (`npm test`):** 3 files, 15 tests passing (including 4-worker OS thread concurrency and isolated discrepancy fixtures).
- **UI + API 12-Step Demonstration:** Verified `$1,000.00` owner investment, `$150.00` payment commit (`201`), equivalent replay (`200`), conflict (`409`), injected failure rollback (`500`), safe retry (`201`), `MATCHED` reconciliation (`2` pairs, `0` discrepancies), and `$1,300.00` persisted totals.

## 7. Known Limitations

- Single-currency (`USD`), single-node SQLite (`WAL` mode), no authentication or multi-tenancy by design.
- `next build` requires `--webpack` on this Windows environment due to Turbopack NTFS junction-point permission errors (`os error 5`).

## 8. Potential Improvements for Aravex Invoicely

1. **Idempotent Invoice Payment Endpoints:** Adopt `idempotency_key` + canonical `request_hash` checks on invoice payment and refund routes to prevent double-charging on network retries.
2. **Integer Minor-Unit Storage:** Ensure all invoice line items, taxes, and discounts are stored and summed in integer minor units before formatting.
3. **Outbox / Reconciliation Job:** Run a periodic reconciliation check comparing external payment gateway settlements against internal invoice ledger postings.
4. **Correlation-ID Audit Trail:** Persist structured audit events for both committed postings and rolled-back/conflicting attempts.
