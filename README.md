# LedgerCore — Financial Engineering Lab

LedgerCore is a compact, local-only financial engineering demonstration built to exercise core accounting and transaction-reliability invariants using synthetic USD data.

> **Provenance Notice:** This codebase was built as an **independent AI-assisted practice demonstration**. It must not be represented as personally authored assignment code for the management assignment. It is kept completely independent of Aravex Invoicely and uses no real customer or payment data.

## Core Capabilities

- **Double-Entry Accounting:** 5 seeded USD accounts (`Cash`, `Accounts Payable`, `Equity`, `Revenue`, `Expense`), balanced journal posting, immutable posted records (enforced via domain checks + SQLite triggers).
- **Exact Monetary Arithmetic:** Integer-cent representation (`USD`) with regex decimal parsing, `BigInt` bounds validation, and `Number.MAX_SAFE_INTEGER` aggregate overflow protection.
- **ACID Atomicity & Rollback:** `better-sqlite3` `BEGIN IMMEDIATE` transactions wrapping journal headers, debit/credit lines, payment records, and success audit events, plus controlled failure injection after line 1.
- **Payment Idempotency:** Durable `UNIQUE` idempotency keys with SHA-256 canonical request hashing (`201` commit, `200` equivalent replay, `409` conflict rejection, and multi-threaded duplicate protection).
- **Reconciliation & Audit:** 1:1 payment-to-journal integrity verification (separate from aggregate ledger balance) and chronological audit logging of both committed and rolled-back operations.
- **Compact 3-Section Workspace:** `Ledger`, `Payment Lab`, and `Reconciliation & Audit` with Light, Dark, and System themes.

## Prerequisites & Installation

- **Node.js:** Tested on `v25.8.1` with `npm 10.9.0` (Windows 11).
- **Native Addon:** Uses `better-sqlite3@12.11.1` (prebuilt Windows x64 binary).

```bash
npm install
```

## Local Execution

```bash
# Production build (uses Webpack; see Runtime Limitations below)
npm run build

# Start local server
npm run start
```

Open [http://localhost:3000](http://localhost:3000).

For local development mode:

```bash
npx next dev --webpack
```

*(Optionally set `LEDGERCORE_DB_PATH` to isolate a custom SQLite database file; defaults to `data/ledgercore.db`.)*

## Testing & Quality Commands

```bash
# Run all automated Vitest suites (unit, SQLite integration, 4-worker concurrency)
npm test

# TypeScript strict check
npm run typecheck

# ESLint check
npm run lint
```

## Practical Demonstration Workflow

1. **Ledger:** Click **Preset: Owner Investment ($1,000)** and **Post Journal** to debit Cash `$1,000.00` and credit Equity `$1,000.00`.
2. **Payment Lab (Normal):** Submit a `$150.00` service payment (`pay-demo-101`) → `Payment Committed (HTTP 201)`.
3. **Payment Lab (Equivalent Replay):** Click **Repeat Request (Duplicate)** with the same key → `Existing Payment Returned (HTTP 200)` with zero new financial rows.
4. **Payment Lab (Conflict):** Click **Conflict Test** with the same key and different amount → `Conflicting Idempotency Key (HTTP 409)`.
5. **Payment Lab (Rollback & Retry):** Enter a fresh key (e.g., `pay-rollback-demo`), click **Simulate Rollback Failure** (`Transaction Rolled Back`), then click **Retry Same Key (Without Failure)** → commits cleanly once.
6. **Reconciliation & Audit:** Verify `MATCHED` status (`2` matched pairs, `0` discrepancies) and inspect the chronological audit trail covering `JOURNAL_POSTED`, `PAYMENT_POSTED`, `IDEMPOTENT_REPLAY`, `IDEMPOTENCY_CONFLICT`, and `PAYMENT_FAILED`.

## Runtime & Webpack Limitations

- **Turbopack on Windows:** `next build` (Turbopack) fails on this Windows environment with `Access is denied (os error 5)` when creating an NTFS junction point for `better-sqlite3` in `.next/node_modules`. `package.json` configures `"build": "next build --webpack"` as the verified workaround.
- **Local-Only Scope:** Failure simulation (`simulateFailureAfterFirstLine`) is restricted to local requests and disabled when `LEDGERCORE_DISABLE_FAILURE_SIMULATION=true`.
