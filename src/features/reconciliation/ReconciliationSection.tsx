'use client';

import * as React from 'react';
import { RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { AuditEventDTO, ReconciliationReportDTO } from '@/features/types';
import { formatCentsUsd } from '@/lib/money';

interface ReconciliationSectionProps {
  reconciliation: ReconciliationReportDTO;
  auditEvents: AuditEventDTO[];
  onRefresh: () => Promise<void>;
}

function outcomeBadgeVariant(outcome: AuditEventDTO['outcome']) {
  switch (outcome) {
    case 'COMMITTED':
      return 'success' as const;
    case 'REPLAYED':
      return 'info' as const;
    case 'CONFLICT':
      return 'warning' as const;
    case 'ROLLED_BACK':
    case 'REJECTED':
      return 'danger' as const;
  }
}

export function ReconciliationSection({
  reconciliation,
  auditEvents,
  onRefresh,
}: ReconciliationSectionProps) {
  const [refreshing, setRefreshing] = React.useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const hasDiscrepancies = reconciliation.discrepancyCount > 0;
  const hasPayments = reconciliation.totalPayments > 0;

  return (
    <div className="space-y-6">
      {/* Reconciliation Summary */}
      <section
        aria-labelledby="recon-summary-heading"
        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h2 id="recon-summary-heading" className="text-base font-semibold">
              Payment-to-Journal Reconciliation
            </h2>
            <p className="text-xs text-[var(--fg-muted)]">
              Verifies 1:1 payment-to-journal links, amount/currency equality, and per-journal line
              integrity (distinct from aggregate ledger balance).
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            isLoading={refreshing}
            onClick={handleRefresh}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Re-run Check
          </Button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3">
            <p className="text-xs text-[var(--fg-muted)]">Status</p>
            <div className="mt-1">
              {hasDiscrepancies ? (
                <Badge variant="danger">DISCREPANCY_FOUND</Badge>
              ) : !hasPayments ? (
                <Badge variant="neutral">NO_PAYMENTS</Badge>
              ) : (
                <Badge variant="success">MATCHED</Badge>
              )}
            </div>
          </div>
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3">
            <p className="text-xs text-[var(--fg-muted)]">Succeeded Payments</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">
              {reconciliation.totalPayments}
            </p>
          </div>
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3">
            <p className="text-xs text-[var(--fg-muted)]">Matched Pairs</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{reconciliation.matchedCount}</p>
          </div>
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3">
            <p className="text-xs text-[var(--fg-muted)]">Discrepancies</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">
              {reconciliation.discrepancyCount}
            </p>
          </div>
        </div>

        {reconciliation.discrepancies.length > 0 && (
          <div className="mt-4 space-y-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger-fg)]">
            <p className="font-semibold">Detected Discrepancies</p>
            <ul className="list-disc space-y-1 pl-5 text-xs">
              {reconciliation.discrepancies.map((d, i) => (
                <li key={`${d.category}-${i}`}>
                  <strong>{d.category}:</strong> {d.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Matched Relationships */}
      <section
        aria-labelledby="recon-matches-heading"
        className="rounded-lg border border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="border-b border-[var(--border-subtle)] px-5 py-3.5">
          <h2 id="recon-matches-heading" className="text-base font-semibold">
            Matched Payment-to-Journal Links
          </h2>
        </div>
        {reconciliation.matches.length === 0 ? (
          <div className="px-5 py-6 text-center text-sm text-[var(--fg-muted)]">
            No committed payments to reconcile yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-raised)] text-xs font-medium text-[var(--fg-muted)]">
                  <th className="px-4 py-2.5">Idempotency Key</th>
                  <th className="px-4 py-2.5">Payment Reference</th>
                  <th className="px-4 py-2.5">Journal Ref</th>
                  <th className="px-4 py-2.5 text-right">Amount (USD)</th>
                </tr>
              </thead>
              <tbody>
                {reconciliation.matches.map((m) => (
                  <tr
                    key={m.paymentId}
                    className="border-b border-[var(--border-subtle)] hover:bg-[var(--surface-raised)]/60"
                  >
                    <td className="px-4 py-2.5 font-mono text-xs">{m.idempotencyKey}</td>
                    <td className="px-4 py-2.5">{m.paymentReference}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{m.journalReference}</td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                      {formatCentsUsd(m.amountCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Chronological Audit Trail */}
      <section
        aria-labelledby="audit-log-heading"
        className="rounded-lg border border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="border-b border-[var(--border-subtle)] px-5 py-3.5">
          <h2 id="audit-log-heading" className="text-base font-semibold">
            Chronological Audit Trail
          </h2>
          <p className="text-xs text-[var(--fg-muted)]">
            Includes committed financial postings, idempotent replays, conflicts, and post-rollback
            failures.
          </p>
        </div>

        {auditEvents.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-[var(--fg-muted)]">
            No audit events recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-raised)] text-xs font-medium text-[var(--fg-muted)]">
                  <th className="px-4 py-2.5">Timestamp (UTC)</th>
                  <th className="px-4 py-2.5">Event</th>
                  <th className="px-4 py-2.5">Outcome</th>
                  <th className="px-4 py-2.5">Reference / Key</th>
                  <th className="px-4 py-2.5">Correlation ID</th>
                  <th className="px-4 py-2.5">Details / Reason</th>
                </tr>
              </thead>
              <tbody>
                {auditEvents.map((ev) => (
                  <tr
                    key={ev.id}
                    className="border-b border-[var(--border-subtle)] hover:bg-[var(--surface-raised)]/60"
                  >
                    <td className="px-4 py-2.5 text-xs text-[var(--fg-muted)] tabular-nums whitespace-nowrap">
                      {ev.createdAt.replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs font-medium">{ev.eventType}</td>
                    <td className="px-4 py-2.5">
                      <Badge variant={outcomeBadgeVariant(ev.outcome)}>{ev.outcome}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      <div>{ev.requestReference ?? '—'}</div>
                      {ev.idempotencyKey && (
                        <div className="font-mono text-[var(--fg-muted)]">{ev.idempotencyKey}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-[var(--fg-muted)]">
                      {ev.correlationId.slice(0, 8)}…
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[var(--fg-muted)]">
                      {ev.reason ? ev.reason : JSON.stringify(ev.details)}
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
