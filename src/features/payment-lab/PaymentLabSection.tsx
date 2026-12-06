'use client';

import * as React from 'react';
import { AlertTriangle, CheckCircle2, Copy, RefreshCw, RotateCcw, ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/FormField';
import type { JournalDTO, PaymentDTO } from '@/features/types';
import { formatCentsUsd } from '@/lib/money';

interface PaymentLabSectionProps {
  payments: PaymentDTO[];
  onRefresh: () => Promise<void>;
}

type OperationState =
  | { kind: 'idle' }
  | { kind: 'processing'; label: string }
  | {
      kind: 'committed';
      payment: PaymentDTO;
      journal: JournalDTO;
      correlationId: string;
    }
  | {
      kind: 'replayed';
      payment: PaymentDTO;
      journal: JournalDTO;
      correlationId: string;
    }
  | {
      kind: 'conflict';
      message: string;
      correlationId?: string;
      attemptedAmount: string;
    }
  | {
      kind: 'rolled_back';
      message: string;
      correlationId?: string;
    }
  | {
      kind: 'error';
      message: string;
      correlationId?: string;
    };

function newIdempotencyKey() {
  return `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function PaymentLabSection({ payments, onRefresh }: PaymentLabSectionProps) {
  const [reference, setReference] = React.useState('Service Order #101');
  const [amount, setAmount] = React.useState('150.00');
  const [idempotencyKey, setIdempotencyKey] = React.useState('pay-demo-101');
  const [opState, setOpState] = React.useState<OperationState>({ kind: 'idle' });
  const isProcessing = opState.kind === 'processing';

  const trimmedKey = idempotencyKey.trim();
  const committedForKey = React.useMemo(
    () => payments.find((p) => p.idempotencyKey === trimmedKey) ?? null,
    [payments, trimmedKey],
  );
  const hasCommittedKey = committedForKey !== null;

  const submitPayment = async (opts: {
    modeLabel: string;
    overrideAmount?: string;
    overrideReference?: string;
    simulateFailureAfterFirstLine?: boolean;
  }) => {
    if (isProcessing) return;
    const effectiveAmount = opts.overrideAmount ?? amount;
    const effectiveReference = opts.overrideReference ?? reference;
    setOpState({ kind: 'processing', label: opts.modeLabel });

    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reference: effectiveReference,
          amount: effectiveAmount,
          idempotencyKey,
          simulateFailureAfterFirstLine: Boolean(opts.simulateFailureAfterFirstLine),
        }),
      });

      const data = (await res.json()) as {
        payment?: PaymentDTO;
        journal?: JournalDTO;
        idempotentReplay?: boolean;
        correlationId?: string;
        error?: string;
        code?: string;
      };

      if (res.status === 201 && data.payment && data.journal) {
        setOpState({
          kind: 'committed',
          payment: data.payment,
          journal: data.journal,
          correlationId: data.correlationId ?? '',
        });
        await onRefresh();
        return;
      }

      if (res.status === 200 && data.idempotentReplay && data.payment && data.journal) {
        setOpState({
          kind: 'replayed',
          payment: data.payment,
          journal: data.journal,
          correlationId: data.correlationId ?? '',
        });
        await onRefresh();
        return;
      }

      if (res.status === 409 || data.code === 'IDEMPOTENCY_CONFLICT') {
        setOpState({
          kind: 'conflict',
          message: data.error ?? 'Idempotency key conflict.',
          correlationId: data.correlationId,
          attemptedAmount: effectiveAmount,
        });
        await onRefresh();
        return;
      }

      if (data.code === 'SIMULATED_FAILURE_ROLLED_BACK') {
        setOpState({
          kind: 'rolled_back',
          message:
            data.error ??
            'Simulated failure after first journal line; all financial writes rolled back.',
          correlationId: data.correlationId,
        });
        await onRefresh();
        return;
      }

      setOpState({
        kind: 'error',
        message: data.error ?? 'Payment request failed.',
        correlationId: data.correlationId,
      });
      await onRefresh();
    } catch (err) {
      setOpState({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Network error submitting payment.',
      });
    }
  };

  const computeConflictingAmount = () => {
    if (committedForKey) {
      return ((committedForKey.amountCents + 2500) / 100).toFixed(2);
    }
    const parsed = Number.parseFloat(amount);
    if (Number.isFinite(parsed) && parsed > 0) {
      return (parsed + 25).toFixed(2);
    }
    return '175.00';
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.15fr_1fr]">
        {/* Payment Controls */}
        <section
          aria-labelledby="payment-lab-heading"
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
        >
          <div className="border-b border-[var(--border-subtle)] pb-3">
            <h2 id="payment-lab-heading" className="text-base font-semibold">
              Payment &amp; Idempotency Lab
            </h2>
            <p className="text-xs text-[var(--fg-muted)]">
              Simulates a USD service payment (Cash debit, Revenue credit) inside a single SQLite{' '}
              <code>BEGIN IMMEDIATE</code> transaction.
            </p>
          </div>

          <div className="mt-4 space-y-4">
            <Input
              label="Payment Reference"
              placeholder="e.g. Service Order #101"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Amount (USD)"
                inputMode="decimal"
                placeholder="150.00"
                className="text-right tabular-nums"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />

              <div className="flex flex-col gap-1.5">
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Input
                      label="Idempotency Key"
                      placeholder="pay-demo-101"
                      value={idempotencyKey}
                      onChange={(e) => setIdempotencyKey(e.target.value)}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => setIdempotencyKey(newIdempotencyKey())}
                    title="Generate new idempotency key"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">Generate new key</span>
                  </Button>
                </div>
              </div>
            </div>

            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
              <p className="text-xs font-medium text-[var(--fg-muted)]">Demonstration Actions</p>
              <div className="flex flex-wrap gap-2.5">
                <Button
                  type="button"
                  variant="primary"
                  isLoading={isProcessing}
                  onClick={() => submitPayment({ modeLabel: 'Submitting payment...' })}
                >
                  Submit Payment
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  isLoading={isProcessing}
                  disabled={!hasCommittedKey}
                  onClick={() =>
                    committedForKey &&
                    submitPayment({
                      modeLabel: 'Sending equivalent duplicate request...',
                      overrideAmount: (committedForKey.amountCents / 100).toFixed(2),
                      overrideReference: committedForKey.reference,
                    })
                  }
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Repeat Request (Duplicate)
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  isLoading={isProcessing}
                  disabled={!hasCommittedKey}
                  onClick={() =>
                    committedForKey &&
                    submitPayment({
                      modeLabel: 'Testing conflicting idempotency key...',
                      overrideAmount: computeConflictingAmount(),
                      overrideReference: committedForKey.reference,
                    })
                  }
                >
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Conflict Test (${computeConflictingAmount()})
                </Button>

                <Button
                  type="button"
                  variant="danger"
                  isLoading={isProcessing}
                  onClick={() =>
                    submitPayment({
                      modeLabel: 'Injecting failure after first journal line...',
                      simulateFailureAfterFirstLine: true,
                    })
                  }
                >
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  Simulate Rollback Failure
                </Button>
              </div>
              <p className="text-xs text-[var(--fg-muted)]">
                {hasCommittedKey && committedForKey
                  ? `Key "${committedForKey.idempotencyKey}" is committed (${formatCentsUsd(committedForKey.amountCents)}). You can now demonstrate an equivalent replay or a conflicting amount.`
                  : 'Submit a payment with this key first to enable duplicate replay and conflict demonstrations.'}
              </p>
            </div>
          </div>
        </section>

        {/* Honest Operation Result Panel */}
        <section
          aria-labelledby="op-result-heading"
          aria-live="polite"
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
        >
          <h2 id="op-result-heading" className="text-base font-semibold">
            Operation Outcome
          </h2>

          {opState.kind === 'idle' && (
            <div className="mt-4 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 text-sm text-[var(--fg-muted)]">
              Submit a payment or run an idempotency/rollback scenario to inspect the actual
              persisted database outcome.
            </div>
          )}

          {opState.kind === 'processing' && (
            <div className="mt-4 rounded-md border border-[var(--info-border)] bg-[var(--info-bg)] p-4 text-sm text-[var(--info-fg)]">
              <p className="font-medium">{opState.label}</p>
              <p className="mt-1 text-xs opacity-90">
                Waiting for authoritative SQLite transaction completion.
              </p>
            </div>
          )}

          {opState.kind === 'committed' && (
            <div className="mt-4 space-y-3 rounded-md border border-[var(--success-border)] bg-[var(--success-bg)] p-4 text-sm text-[var(--success-fg)]">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Payment Committed (HTTP 201)</span>
              </div>
              <p className="text-xs">
                New payment and balanced journal committed atomically: Cash debited{' '}
                <strong>{formatCentsUsd(opState.payment.amountCents)}</strong>, Revenue credited{' '}
                <strong>{formatCentsUsd(opState.payment.amountCents)}</strong>.
              </p>
              <dl className="grid grid-cols-1 gap-1 text-xs tabular-nums">
                <div>
                  <dt className="inline font-medium">Payment ID: </dt>
                  <dd className="inline font-mono">{opState.payment.id}</dd>
                </div>
                <div>
                  <dt className="inline font-medium">Journal Ref: </dt>
                  <dd className="inline font-mono">{opState.journal.reference}</dd>
                </div>
                <div>
                  <dt className="inline font-medium">Correlation ID: </dt>
                  <dd className="inline font-mono">{opState.correlationId}</dd>
                </div>
              </dl>
            </div>
          )}

          {opState.kind === 'replayed' && (
            <div className="mt-4 space-y-3 rounded-md border border-[var(--info-border)] bg-[var(--info-bg)] p-4 text-sm text-[var(--info-fg)]">
              <div className="flex items-center gap-2 font-semibold">
                <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Existing Payment Returned — Idempotent Replay (HTTP 200)</span>
              </div>
              <p className="text-xs">
                No new journal or payment was created. The original committed record for key{' '}
                <code>{opState.payment.idempotencyKey}</code> was returned safely.
              </p>
              <dl className="grid grid-cols-1 gap-1 text-xs tabular-nums">
                <div>
                  <dt className="inline font-medium">Original Payment ID: </dt>
                  <dd className="inline font-mono">{opState.payment.id}</dd>
                </div>
                <div>
                  <dt className="inline font-medium">Original Journal Ref: </dt>
                  <dd className="inline font-mono">{opState.journal.reference}</dd>
                </div>
                <div>
                  <dt className="inline font-medium">Correlation ID: </dt>
                  <dd className="inline font-mono">{opState.correlationId}</dd>
                </div>
              </dl>
            </div>
          )}

          {opState.kind === 'conflict' && (
            <div className="mt-4 space-y-2 rounded-md border border-[var(--warning-border)] bg-[var(--warning-bg)] p-4 text-sm text-[var(--warning-fg)]">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Conflicting Idempotency Key (HTTP 409)</span>
              </div>
              <p className="text-xs">
                Attempted amount <strong>${opState.attemptedAmount}</strong> conflicts with the
                committed request for key <code>{idempotencyKey}</code>. Rejected with zero
                financial writes.
              </p>
              <p className="text-xs">{opState.message}</p>
              {opState.correlationId && (
                <p className="font-mono text-xs">Correlation ID: {opState.correlationId}</p>
              )}
            </div>
          )}

          {opState.kind === 'rolled_back' && (
            <div className="mt-4 space-y-3 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger-fg)]">
              <div className="flex items-center gap-2 font-semibold">
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Transaction Rolled Back (Simulated Failure)</span>
              </div>
              <p className="text-xs">{opState.message}</p>
              <p className="text-xs font-medium">
                Zero partial journal lines or payments were persisted. You can safely retry with the
                same idempotency key.
              </p>
              {opState.correlationId && (
                <p className="font-mono text-xs">Correlation ID: {opState.correlationId}</p>
              )}
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => submitPayment({ modeLabel: 'Retrying after rollback...' })}
                >
                  Retry Same Key (Without Failure)
                </Button>
              </div>
            </div>
          )}

          {opState.kind === 'error' && (
            <div className="mt-4 space-y-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger-fg)]">
              <p className="font-semibold">Application / Validation Error</p>
              <p className="text-xs">{opState.message}</p>
              {opState.correlationId && (
                <p className="font-mono text-xs">Correlation ID: {opState.correlationId}</p>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Committed Payments Table */}
      <section
        aria-labelledby="payments-history-heading"
        className="rounded-lg border border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="border-b border-[var(--border-subtle)] px-5 py-3.5">
          <h2 id="payments-history-heading" className="text-base font-semibold">
            Committed Payments
          </h2>
          <p className="text-xs text-[var(--fg-muted)]">
            Persisted payment records linked 1:1 to posted double-entry journals.
          </p>
        </div>

        {payments.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-[var(--fg-muted)]">
            No payments committed yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-raised)] text-xs font-medium text-[var(--fg-muted)]">
                  <th className="px-4 py-2.5">Idempotency Key</th>
                  <th className="px-4 py-2.5">Reference</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Amount (USD)</th>
                  <th className="px-4 py-2.5">Journal ID</th>
                  <th className="px-4 py-2.5">Created (UTC)</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr
                    key={p.id}
                    className="border-b border-[var(--border-subtle)] hover:bg-[var(--surface-raised)]/60"
                  >
                    <td className="px-4 py-2.5 font-mono text-xs">{p.idempotencyKey}</td>
                    <td className="px-4 py-2.5">{p.reference}</td>
                    <td className="px-4 py-2.5">
                      <Badge variant="success">{p.status}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                      {formatCentsUsd(p.amountCents)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-[var(--fg-muted)]">
                      {p.journalId.slice(0, 8)}…
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[var(--fg-muted)] tabular-nums">
                      {p.createdAt.replace('T', ' ').slice(0, 19)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
