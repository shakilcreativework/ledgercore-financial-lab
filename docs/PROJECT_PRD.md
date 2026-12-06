# LedgerCore — Project PRD
Version 1.1 | Small independent local financial engineering lab

## Objective
Demonstrate double-entry accounting, ACID, payment idempotency, reconciliation, audit trails and accurate monetary calculations. Use synthetic data only; keep independent of Aravex Invoicely.

## Implementation integrity
The manager requires personally written code without AI generation. This PRD supports planning. An AI-assisted build is a separate practice demonstration unless management approves its use for the assignment.

## Stack and scope
TypeScript, Node.js, SQLite and a lightweight local web interface. Single currency USD. No real payments, authentication, cloud services, multi-tenancy or production deployment.

## Core requirements
- Seed Cash, Equity, Revenue, Expense and Accounts Payable accounts.
- Post journals with at least two valid lines, each with exactly one positive debit or credit. Reject unequal totals. Posted journals are immutable.
- Store integer cents; validate decimal precision and bounds, including aggregate arithmetic.
- Commit journal header, lines, payment result and success audit in one actual database transaction. Enforce foreign keys and uniqueness.
- Simulate service payments (Cash debit, Revenue credit). Durable unique idempotency key and canonical request identity: equivalent retries return original result; conflicting reuse rejects; concurrent duplicates produce one financial effect.
- Inject a controlled failure after first journal line insertion, before commit. Roll back all financial writes. Record failed attempt separately after rollback and allow safe retry.
- Reconcile successful payments against posted journals, checking amounts, currency, missing or duplicate links and journal balance. Balance alone does not establish correctness.
- Audit timestamp, request reference, event type, outcome and safe failure reason.

## Compact UI
One workspace with three tabs:
- Ledger: debit/credit totals, difference, journal form and transaction table.
- Payment Lab: amount, reference, idempotency key, normal payment, repeat request and controlled failure.
- Reconciliation & Audit: matching results, discrepancies and chronological event history.

Use readable semantic typography, aligned monetary columns, restrained styling, accessible keyboard controls, responsive layouts and real operation feedback. Distinguish simulated failures from real errors. Never fabricate success or progress. Private UX Intelligence use is limited to authorized independent practice.

## Acceptance tests
| Scenario | Expected result |
|---|---|
| Owner investment $1,000 | Cash debit and Equity credit |
| Service payment $150 | Cash debit and Revenue credit |
| Unbalanced journal | Rejected, no financial writes |
| Equivalent duplicate | Original result, no new journal |
| Same key, different amount | Conflict, no new journal |
| Concurrent duplicates | Exactly one financial effect |
| Injected failure after first line | No partial financial records or success audit |
| Retry after rollback | One successful posting |
| Restart | Committed records persist |
| Reconciliation | Correct matches and detected discrepancy in isolated fixture |
| Exact arithmetic | Accurate decimal inputs and totals |

Use actual disposable SQLite databases for integration tests. Verify persisted row counts and amounts before and after failures and duplicates. Report actual results and limitations.

## Fast delivery plan
1. Financial core and schema: 45–60 minutes.
2. Atomic posting, idempotency, rollback and reconciliation tests: 60–90 minutes.
3. Compact interface and smoke checks: 45–60 minutes.
4. Technical notes and review: 20–30 minutes.

Estimated 3–4 hours for AI-assisted practice, not guaranteed. Prioritize correctness; do not skip acceptance tests.

## Deliverables
- Runnable local application and setup instructions.
- Automated tests and actual verification results.
- Short TECHNICAL_LEARNING.md explaining implementation, ACID, idempotency, reconciliation, audit, monetary accuracy, limitations and potential improvements for Aravex Invoicely. Personal learning claims must reflect actual understanding.

## Learning handoff
Capture sanitized reusable UX lessons at meaningful milestones under UXGI-TPLC/1.0. Keep compatibility pending until current approved build is verified. No automatic master pack changes or unverified transfer claims.
