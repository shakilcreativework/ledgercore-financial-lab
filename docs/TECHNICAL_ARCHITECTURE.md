# LedgerCore — Technical Architecture

**Version:** 1.0 (Command 01 — Foundation & Architecture Plan)  
**Scope:** Local-only independent financial engineering demonstration  
**Status:** Planning & architecture baseline (no implementation code generated)

---

## 1. Project Scope

LedgerCore is a small, local-only financial engineering lab demonstrating core financial software invariants using synthetic data:

- Double-entry accounting with immutable posted journals.
- Exact integer-based USD monetary arithmetic (minor units / cents).
- Real SQLite ACID transaction boundaries, controlled failure injection, and complete rollback.
- Durable payment idempotency (equivalent retry, conflicting reuse rejection, and concurrent duplicate protection).
- Automated payment-to-journal reconciliation and discrepancy detection.
- Chronological audit trail covering both committed operations and post-rollback failures.
- A compact, single-workspace, human-centered web interface with three primary sections: **Ledger**, **Payment Lab**, and **Reconciliation & Audit**.

### Out of Scope
- Real payment gateways, live customer data, authentication/multi-tenancy, cloud deployment, Redux, Prisma, Supabase, Redis, Docker, or microservices.
- Any shared code, data, or coupling with Aravex Invoicely.

---

## 2. Approved Technology Stack

| Layer | Technology | Role |
|---|---|---|
| Framework & Runtime | Next.js (App Router), React, TypeScript (`strict: true`), Node.js, npm | Application shell, Route Handlers, SSR/client UI |
| Styling & UI | Tailwind CSS v4, `clsx`, `tailwind-merge`, `class-variance-authority`, `lucide-react` | Utility-first styling, semantic tokens, variant composition, icons |
| Primitives & Motion | Radix UI (only where genuinely needed, e.g., Tabs/Dialog), CSS transitions | Accessible keyboard/focus primitives and reduced-motion-safe transitions |
| Backend & Validation | Next.js Route Handlers (Node.js runtime), `zod` | Request/response schema validation and API endpoints |
| Database | SQLite via `better-sqlite3` | Synchronous ACID persistence, foreign keys, `BEGIN IMMEDIATE` transactions |
| Testing & Quality | Vitest, ESLint, Prettier, `tsc --noEmit` | Integration tests with disposable SQLite DBs, linting, formatting, type-checking |

---

## 3. Dependency Compatibility Findings

Verified on the local workstation during Command 01:

- **OS:** Windows 11 (`Microsoft Windows NT 10.0.26300.0`)
- **Node.js:** `v25.8.1`
- **npm:** `10.9.0`
- **Local Build Tools:** Python 3.12 is present on `PATH`; `cl.exe` (Visual Studio C++ Build Tools) was **not** found on `PATH`.

### Compatibility Assessment & Recommended Versions

| Package | Verified / Installed Version | Compatibility & Notes |
|---|---|---|
| `next` | `16.5.0` | Compatible with Node `v25.8.1`. Configured with `serverExternalPackages: ['better-sqlite3']` and `next build --webpack` (Turbopack hits Windows junction-point `Access is denied (os error 5)` in restricted environments). |
| `react`, `react-dom` | `19.3.1` | Paired with Next.js App Router. |
| `typescript` | `5.9.3` | `"strict": true`, `"noUncheckedIndexedAccess": true`. |
| `better-sqlite3` | `12.11.1` | Prebuilt Windows x64 binary installed and verified at runtime on Node `v25.8.1` without requiring `cl.exe`. |
| `@types/better-sqlite3` | `^7.6.12` | TypeScript definitions for `better-sqlite3`. |
| `zod` | `3.25.76` | Pure TypeScript; no native dependencies. |
| `tailwindcss`, `@tailwindcss/postcss` | `4.3.5` | CSS-first `@theme` tokens and `@custom-variant dark`. |
| `clsx`, `tailwind-merge`, `class-variance-authority`, `lucide-react` | `2.1.1` / `3.7.3` / `0.7.1` / `0.511.0` | Pure JS/TS; React 19 compatible. |
| `vitest` | `3.2.7` | Financial integration tests run in `environment: 'node'` against disposable SQLite databases. |

---

## 4. Proposed Project Structure

```text
ledgercore-financial-lab/
├── docs/
│   ├── PROJECT_PRD.md
│   ├── TECHNICAL_ARCHITECTURE.md
│   ├── TECHNICAL_LEARNING.md          (created after implementation)
│   └── VERIFICATION_REPORT.md         (created after test verification)
├── src/
│   ├── app/
│   │   ├── layout.tsx                 (root layout, theme script/provider, metadata)
│   │   ├── page.tsx                   (single-workspace shell with 3 sections)
│   │   └── api/
│   │       ├── ledger/route.ts        (GET summary & journals, POST journal)
│   │       ├── payments/route.ts      (POST simulated payment with idempotency & failure injection)
│   │       └── reconciliation/route.ts (GET reconciliation report & audit events)
│   ├── components/                    (shared UI primitives: Button, Badge, Table, Input, Tabs, ThemeToggle)
│   ├── features/
│   │   ├── ledger/                    (Ledger tab UI & client state)
│   │   ├── payment-lab/               (Payment Lab tab UI & client state)
│   │   └── reconciliation/            (Reconciliation & Audit tab UI & client state)
│   ├── lib/
│   │   ├── money.ts                   (integer-cent parsing, formatting, safe arithmetic)
│   │   └── validation.ts              (Zod schemas for journals and payments)
│   └── server/
│       ├── db/
│       │   ├── connection.ts          (SQLite singleton/factory, PRAGMA foreign_keys=ON, WAL)
│       │   ├── schema.ts              (DDL & idempotent account seeding)
│       │   └── seed.ts                (5 core accounts: Cash, Equity, Revenue, Expense, Accounts Payable)
│       ├── ledger/
│       │   └── service.ts             (double-entry validation, atomic journal posting, queries)
│       ├── payments/
│       │   └── service.ts             (idempotency, canonical request hash, failure injection, rollback)
│       ├── reconciliation/
│       │   └── service.ts             (payment-to-journal matching, discrepancy checks)
│       └── audit/
│           └── service.ts             (chronological audit logging, correlation IDs)
├── tests/                             (Vitest integration suites using disposable SQLite DBs)
├── data/                              (local SQLite database file, gitignored)
├── README.md
└── .gitignore
```

---

## 5. Financial Architecture & Module Boundaries

1. **Presentation & Interaction (`src/app/page.tsx`, `src/components/`, `src/features/`)**:
   - Pure UI rendering, accessible form controls, keyboard navigation, and honest async state handling.
   - Contains **no** accounting rules, balance calculations, or direct database imports.
2. **Application API Boundary (`src/app/api/**/route.ts`)**:
   - Forces `export const runtime = 'nodejs'`.
   - Validates incoming payloads with `zod`, generates/propagates `correlationId`, invokes domain services, and maps domain errors to explicit HTTP status codes (`400`, `409`, `422`, `500`).
3. **Monetary & Validation Utilities (`src/lib/`)**:
   - Pure functions shared safely by client formatting and server validation.
   - Server-side `src/server/` remains the sole authority for persisted totals and balances.
4. **Financial Domain & Persistence (`src/server/`)**:
   - Encapsulates SQLite connection lifecycle, transaction boundaries, double-entry posting, idempotency, reconciliation, and audit logging.
   - Designed so every service accepts a `Database` instance, enabling isolated disposable SQLite databases in Vitest without mocking SQL.

---

## 6. Proposed Database Relationships

SQLite with `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`.

```text
accounts (id PK, code UNIQUE, name, type, normal_balance, created_at)
    │
    └──< journal_lines (id PK, journal_id FK -> journals.id, account_id FK -> accounts.id,
                        debit_cents CHECK >= 0, credit_cents CHECK >= 0,
                        CHECK ((debit_cents > 0 AND credit_cents = 0) OR (credit_cents > 0 AND debit_cents = 0)))

journals (id PK, reference UNIQUE, description, currency CHECK ='USD',
          total_debit_cents, total_credit_cents, created_at)
    │
    ├──< journal_lines
    └──< payments (id PK, idempotency_key UNIQUE, request_hash, amount_cents CHECK > 0,
                   currency CHECK ='USD', reference, status, journal_id FK -> journals.id UNIQUE,
                   created_at)

audit_events (id PK, correlation_id, event_type, outcome, request_reference,
              idempotency_key, details_json, reason, created_at)
```

### Seeded Chart of Accounts (USD)
1. `1000` — **Cash** (`ASSET`, normal `DEBIT`)
2. `2000` — **Accounts Payable** (`LIABILITY`, normal `CREDIT`)
3. `3000` — **Equity** (`EQUITY`, normal `CREDIT`)
4. `4000` — **Revenue** (`REVENUE`, normal `CREDIT`)
5. `5000` — **Expense** (`EXPENSE`, normal `DEBIT`)

---

## 7. Financial Integrity Invariants

### A. Double-Entry Accounting
- Every journal must have at least **2** lines referencing active seeded accounts.
- Each line must have **either** `debit_cents > 0` and `credit_cents = 0`, **or** `credit_cents > 0` and `debit_cents = 0` (enforced in both domain logic and SQLite `CHECK` constraints).
- `sum(debit_cents) === sum(credit_cents)` and `sum(debit_cents) > 0`.
- Unbalanced journals are rejected before any write; posted journals are **immutable** (no `UPDATE` or `DELETE` paths).

### B. Monetary Accuracy
- Single currency: `USD` only.
- All monetary values stored and computed as **integer cents** (`number` constrained to `Number.isSafeInteger` and `<= 999_999_999_99` cents / `$999,999,999.99` per transaction, with checked aggregate addition).
- Decimal input strings (e.g., `"150.00"`, `"1000.5"`) are parsed via regex `/^\d+(\.\d{1,2})?$/` into integer cents without floating-point arithmetic (`parseFloat` multiplication is avoided).
- All displayed totals and balance differences are computed server-side from persisted `journal_lines`.

---

## 8. Transaction Boundaries & Controlled Failure Injection

- All multi-table writes (`journals` + `journal_lines` + `payments` + success `audit_events`) execute inside a single synchronous `better-sqlite3` `db.transaction(...).immediate()` block (`BEGIN IMMEDIATE`), which acquires a write lock up front and prevents mid-transaction SQLite `SQLITE_BUSY` deadlocks.
- **Controlled Failure Injection:** When `simulateFailureAfterFirstLine: true` is passed to the payment lab flow:
  1. The transaction inserts the `journals` header and the **first** `journal_lines` row (Cash debit).
  2. Before inserting the second `journal_lines` row (Revenue credit) or `payments` row, the domain service throws a `SimulatedTransactionFailureError`.
  3. `better-sqlite3` automatically executes `ROLLBACK`, leaving **zero** partial `journals`, `journal_lines`, `payments`, or success `audit_events`.
  4. **After** rollback completes, the service records a separate `PAYMENT_FAILED` audit event (`outcome: 'ROLLED_BACK'`) with the correlation ID and safe failure reason.
  5. Because no `payments` row or idempotency lock was committed, a subsequent retry with the same idempotency key succeeds cleanly with **one** financial effect.

---

## 9. Payment Idempotency Strategy

1. **Canonical Request Identity:** Compute a deterministic SHA-256 `request_hash` over `{ amount_cents, currency: 'USD', reference: reference.trim() }`.
2. **Pre-check & Durable Uniqueness:** `payments.idempotency_key` has a `UNIQUE` index.
   - If `idempotency_key` does not exist: execute atomic `BEGIN IMMEDIATE` transaction inserting journal, lines, payment, and `PAYMENT_POSTED` audit event.
   - If `idempotency_key` exists with **matching** `request_hash`: return the original committed payment and journal result (`idempotentReplay: true`, HTTP `200`), creating **no** new journal or payment, and log an `IDEMPOTENT_REPLAY` audit event.
   - If `idempotency_key` exists with **different** `request_hash`: reject with HTTP `409 Conflict`, creating **no** financial writes, and log an `IDEMPOTENCY_CONFLICT` audit event.
3. **Concurrent Duplicate Requests:** Under `BEGIN IMMEDIATE`, concurrent requests serialize at SQLite's write lock. The first commits the `idempotency_key`; the second either sees the committed row in its transaction or catches `SQLITE_CONSTRAINT_UNIQUE` and resolves via the same `request_hash` check (replay vs `409` conflict), guaranteeing **exactly one** financial effect.

---

## 10. Reconciliation & Audit Strategy

### Reconciliation (`src/server/reconciliation/service.ts`)
Evaluates actual persisted database state (beyond simple debit/credit equality):
- **Payment-to-Journal Matching:** Every `SUCCEEDED` payment must link to exactly one posted journal, and its `amount_cents` and `currency` must equal the journal's `total_debit_cents` and `currency`.
- **Duplicate Link Detection:** Flags any journal referenced by more than one payment.
- **Orphan / Missing Link Detection:** Flags payments missing a valid journal or payment-type journals missing a corresponding payment.
- **Journal Balance Integrity:** Re-sums `journal_lines` per journal (`sum(debit_cents) === sum(credit_cents)` and `line_count >= 2`) to detect any out-of-band or fixture-seeded corruption.
- Returns structured `matchedCount`, `discrepancyCount`, and categorized discrepancy records.

### Audit Trail (`src/server/audit/service.ts`)
- Every financial attempt generates a `correlation_id` (UUID v4) and UTC ISO-8601 timestamp.
- **Success events** (`JOURNAL_POSTED`, `PAYMENT_POSTED`) commit atomically inside the same `BEGIN IMMEDIATE` transaction as the financial rows.
- **Rejection / Replay / Rollback events** (`JOURNAL_REJECTED`, `IDEMPOTENT_REPLAY`, `IDEMPOTENCY_CONFLICT`, `PAYMENT_FAILED`) are written separately after validation rejection or transaction rollback so the audit trail remains complete without polluting uncommitted financial transactions.

---

## 11. Compact UX Architecture

### Workspace & Navigation
- **Single-page workspace** with a compact header (app identity, database status indicator, Light/Dark/System theme toggle) and three accessible tabs:
  1. **Ledger:** Compact summary strip (Total Debits, Total Credits, Balance Difference, Posted Count), balanced journal creation form (with dynamic line rows and live client-side balance preview alongside authoritative server validation), and transaction history table with expandable/selectable journal line details.
  2. **Payment Lab:** Service payment form (Amount USD, Reference, Idempotency Key with quick-fill/reset helpers) and explicit action controls for: Normal Payment, Repeat Request (Idempotent Replay), Conflicting Request (Same Key / Different Amount), and Controlled Failure Injection (Rollback Demo), paired with an honest, real-time Operation Result panel showing correlation ID, HTTP outcome, and persisted effect.
  3. **Reconciliation & Audit:** Summary status banner (Matched vs Discrepancies), discrepancy table, and chronological audit event log with outcome badges and correlation IDs.

### Visual & Interaction Standards
- **Typography & Alignment:** Clear role-based scale (`14px`–`16px` body, `12px`–`13px` table metadata/captions), `tabular-nums` and right-alignment for all monetary columns, `1.5` body line-height.
- **Restraint & Density:** Purposeful borders and subtle surface elevation rather than decorative gradients, oversized hero cards, or vanity KPIs.
- **Themes & Accessibility:** Semantic CSS variables supporting Light, Dark, and System themes with `>= 4.5:1` text contrast and `>= 3:1` focus-ring contrast across both themes; full keyboard navigation (`Tab`, `Enter`, `Space`, arrow keys on tabs), visible `:focus-visible` outlines, and `prefers-reduced-motion` support.
- **Truthful State Integrity:** Disable/guard duplicate submits while in-flight without losing form input; clearly distinguish simulated rollback failures (`ROLLED_BACK`) from unexpected system errors; never show fake progress bars or optimistic success states before server commit.

---

## 12. Acceptance Test Plan (Vitest + Disposable SQLite)

All financial tests will create a fresh temporary SQLite file per test suite/case, run schema + seed, and assert exact persisted row counts and cent amounts:

1. **Owner investment ($1,000.00):** Posts `Cash` debit `100000` and `Equity` credit `100000`; `journals = 1`, `journal_lines = 2`.
2. **Unbalanced journal rejection:** Debit `10000`, Credit `5000` -> rejected; `journals = 0`, `journal_lines = 0`, `JOURNAL_REJECTED` audit recorded.
3. **Invalid monetary input rejection:** Negative, zero, `> 2` decimal places (`"10.123"`), or overflow -> rejected with no financial writes.
4. **Successful simulated payment ($150.00):** Posts `Cash` debit `15000`, `Revenue` credit `15000`, `payments = 1`, `PAYMENT_POSTED` audit committed atomically.
5. **Equivalent duplicate payment:** Same `idempotency_key` + same amount/reference -> returns original payment/journal; `journals = 1`, `payments = 1`.
6. **Conflicting idempotency-key reuse:** Same `idempotency_key` + different amount -> rejected (`409`); `journals = 1`, `payments = 1`, `IDEMPOTENCY_CONFLICT` audit recorded.
7. **Concurrent duplicate requests:** Parallel `Promise.all` calls with identical `idempotency_key` -> exactly `1` journal and `1` payment persisted.
8. **Controlled failure after first journal line:** Injected error after Cash debit line -> transaction rolls back; `journals = 0`, `journal_lines = 0`, `payments = 0`, `PAYMENT_FAILED` audit recorded separately.
9. **Retry after rollback:** Resubmit same `idempotency_key` without failure flag -> succeeds; `journals = 1`, `journal_lines = 2`, `payments = 1`.
10. **Exact monetary arithmetic:** Decimal inputs (`"0.10"`, `"0.20"`, `"19.99"`) sum to exact integer cents (`2029`) with zero floating-point drift.
11. **Reconciliation match & discrepancy detection:** Clean fixture reports `0` discrepancies; isolated corrupted fixture (amount mismatch or orphan payment) reports exact discrepancy category.
12. **Audit trail consistency:** Correlation IDs, timestamps, and outcomes match committed and rolled-back operations.
13. **Persistence after restart:** Closing and reopening the SQLite database file preserves all committed journals, lines, payments, and audit events.

---

## 13. Known Limitations & Unresolved Decisions

1. **Native `better-sqlite3` Prebuild on Node v25.8.1:** `cl.exe` is not installed on `PATH`. If `npm install` cannot fetch a prebuilt binary for Node 25 on Windows x64, either Visual Studio C++ Build Tools must be installed or Node LTS (v22/v24) should be used.
2. **Next.js Major Version Choice:** Both Next.js 15.x and 16.x are viable; the exact version will be locked during Command 02 initialization.
3. **Single-User Local Lab:** No authentication, authorization, multi-currency, or concurrent multi-node locking is included by design.
4. **UX Intelligence Learning Handoff:** Design decisions here are proposed baseline decisions. Runtime/visual verification remains `NOT VERIFIED` until UI implementation and browser checks are executed.
