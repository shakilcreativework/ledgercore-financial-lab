'use client';

import * as React from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/FormField';
import type { AccountDTO, JournalDTO, LedgerSummaryDTO } from '@/features/types';
import { formatCentsUsd, parseUsdToCents } from '@/lib/money';

interface DraftLine {
  key: string;
  accountCode: string;
  side: 'DEBIT' | 'CREDIT';
  amount: string;
}

interface LedgerSectionProps {
  accounts: AccountDTO[];
  summary: LedgerSummaryDTO;
  journals: JournalDTO[];
  onRefresh: () => Promise<void>;
}

type ValidationState =
  | { kind: 'incomplete'; label: string; badge: 'neutral'; detail: string }
  | { kind: 'invalid_money'; label: string; badge: 'danger'; detail: string }
  | { kind: 'unbalanced'; label: string; badge: 'warning'; detail: string }
  | { kind: 'ready'; label: string; badge: 'success'; detail: string };

function inspectLineAmount(val: string): { status: 'empty' | 'valid' | 'invalid'; cents: number } {
  const trimmed = val.trim();
  if (!trimmed) return { status: 'empty', cents: 0 };
  try {
    return { status: 'valid', cents: parseUsdToCents(trimmed) };
  } catch {
    return { status: 'invalid', cents: 0 };
  }
}

export function LedgerSection({ accounts, summary, journals, onRefresh }: LedgerSectionProps) {
  const [reference, setReference] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [lines, setLines] = React.useState<DraftLine[]>([
    { key: 'line-1', accountCode: '1000', side: 'DEBIT', amount: '' },
    { key: 'line-2', accountCode: '3000', side: 'CREDIT', amount: '' },
  ]);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    type: 'success' | 'error';
    message: string;
    correlationId?: string;
  } | null>(null);
  const [expandedJournalId, setExpandedJournalId] = React.useState<string | null>(null);

  const preview = React.useMemo(() => {
    let debit = 0;
    let credit = 0;
    let hasEmpty = false;
    let hasInvalid = false;

    for (const l of lines) {
      const check = inspectLineAmount(l.amount);
      if (check.status === 'empty') {
        hasEmpty = true;
      } else if (check.status === 'invalid') {
        hasInvalid = true;
      } else if (l.side === 'DEBIT') {
        debit += check.cents;
      } else {
        credit += check.cents;
      }
    }

    const diff = debit - credit;
    const hasMeta = reference.trim().length >= 2 && description.trim().length >= 2;

    let validation: ValidationState;
    if (hasInvalid) {
      validation = {
        kind: 'invalid_money',
        label: 'Invalid monetary input',
        badge: 'danger',
        detail: 'Use positive USD amounts with at most 2 decimal places (e.g. 150.00).',
      };
    } else if (hasEmpty || lines.length < 2) {
      validation = {
        kind: 'incomplete',
        label: 'Incomplete journal',
        badge: 'neutral',
        detail: 'Enter positive USD amounts for all journal lines.',
      };
    } else if (debit === 0 || diff !== 0) {
      validation = {
        kind: 'unbalanced',
        label: 'Unbalanced journal',
        badge: 'warning',
        detail: `Debits (${formatCentsUsd(debit)}) must equal Credits (${formatCentsUsd(credit)}).`,
      };
    } else if (!hasMeta) {
      validation = {
        kind: 'incomplete',
        label: 'Missing reference or description',
        badge: 'neutral',
        detail: 'Provide a journal reference and description (at least 2 characters each).',
      };
    } else {
      validation = {
        kind: 'ready',
        label: 'Balanced & ready to post',
        badge: 'success',
        detail: 'Debits equal Credits; ready for authoritative server validation.',
      };
    }

    return {
      debit,
      credit,
      diff,
      validation,
      canSubmit: validation.kind === 'ready',
    };
  }, [lines, reference, description]);

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      {
        key: `line-${Date.now()}-${prev.length + 1}`,
        accountCode: accounts[0]?.code ?? '1000',
        side: 'DEBIT',
        amount: '',
      },
    ]);
  };

  const removeLine = (key: string) => {
    setLines((prev) => (prev.length > 2 ? prev.filter((l) => l.key !== key) : prev));
  };

  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const fillOwnerInvestment = () => {
    const suffix = String(journals.length + 1).padStart(3, '0');
    setReference(`INV-${suffix}`);
    setDescription('Owner initial capital investment');
    setLines([
      { key: 'line-1', accountCode: '1000', side: 'DEBIT', amount: '1000.00' },
      { key: 'line-2', accountCode: '3000', side: 'CREDIT', amount: '1000.00' },
    ]);
    setFeedback(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || !preview.canSubmit) return;
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reference,
          description,
          lines: lines.map((l) => ({
            accountCode: l.accountCode,
            side: l.side,
            amount: l.amount,
          })),
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        correlationId?: string;
        journal?: JournalDTO;
      };

      if (!res.ok) {
        setFeedback({
          type: 'error',
          message: data.error ?? 'Journal posting rejected by server.',
          correlationId: data.correlationId,
        });
        await onRefresh();
        return;
      }

      setFeedback({
        type: 'success',
        message: `Journal ${data.journal?.reference ?? ''} committed (${formatCentsUsd(data.journal?.totalDebitCents ?? 0)}).`,
        correlationId: data.correlationId,
      });
      setReference('');
      setDescription('');
      setLines([
        { key: 'line-1', accountCode: '1000', side: 'DEBIT', amount: '' },
        { key: 'line-2', accountCode: '3000', side: 'CREDIT', amount: '' },
      ]);
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Network error submitting journal.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasJournals = summary.journalCount > 0;
  const isBalanced = hasJournals && summary.balanceDifferenceCents === 0;

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <section aria-label="Ledger summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--fg-muted)]">Total Debits (USD)</p>
          <p className="mt-1.5 text-xl font-semibold tracking-tight tabular-nums">
            {formatCentsUsd(summary.totalDebitCents)}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--fg-muted)]">Total Credits (USD)</p>
          <p className="mt-1.5 text-xl font-semibold tracking-tight tabular-nums">
            {formatCentsUsd(summary.totalCreditCents)}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--fg-muted)]">Balance Difference</p>
          <p className="mt-1.5 text-xl font-semibold tracking-tight tabular-nums">
            {formatCentsUsd(summary.balanceDifferenceCents)}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--fg-muted)]">Ledger Integrity</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {!hasJournals ? (
              <Badge variant="neutral">Empty Ledger</Badge>
            ) : (
              <Badge variant={isBalanced ? 'success' : 'danger'}>
                {isBalanced ? 'Balanced' : 'Imbalanced'}
              </Badge>
            )}
            <span className="text-xs text-[var(--fg-muted)] tabular-nums">
              {summary.journalCount} {summary.journalCount === 1 ? 'journal' : 'journals'}
            </span>
          </div>
        </div>
      </section>

      {/* Journal Creation Form */}
      <section
        aria-labelledby="create-journal-heading"
        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h2 id="create-journal-heading" className="text-base font-semibold tracking-tight">
              Post Double-Entry Journal
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--fg-muted)]">
              Server enforces valid accounts, positive integer cents, and equal debit/credit totals.
            </p>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={fillOwnerInvestment}>
            Preset: Owner Investment ($1,000)
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Journal Reference"
              placeholder="e.g. INV-001"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              required
            />
            <Input
              label="Description"
              placeholder="e.g. Owner capital contribution"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--fg-muted)]">
                Journal Lines ({lines.length})
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={addLine}>
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Add Line</span>
              </Button>
            </div>

            <div className="hidden gap-3 px-1 text-xs font-medium text-[var(--fg-muted)] sm:grid sm:grid-cols-[minmax(0,1.6fr)_130px_160px_40px]">
              <span>Account</span>
              <span>Side</span>
              <span className="text-right">Amount (USD)</span>
              <span className="sr-only">Remove</span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] rounded-md border border-[var(--border-subtle)]">
              {lines.map((line, idx) => (
                <div
                  key={line.key}
                  className="grid grid-cols-1 gap-2.5 p-2.5 sm:grid-cols-[minmax(0,1.6fr)_130px_160px_40px] sm:items-center sm:gap-3"
                >
                  <Select
                    aria-label={`Line ${idx + 1} account`}
                    value={line.accountCode}
                    onChange={(e) => updateLine(line.key, { accountCode: e.target.value })}
                  >
                    {accounts.map((acct) => (
                      <option key={acct.id} value={acct.code}>
                        {acct.code} — {acct.name} ({acct.type})
                      </option>
                    ))}
                  </Select>

                  <Select
                    aria-label={`Line ${idx + 1} side`}
                    value={line.side}
                    onChange={(e) =>
                      updateLine(line.key, { side: e.target.value as 'DEBIT' | 'CREDIT' })
                    }
                  >
                    <option value="DEBIT">DEBIT</option>
                    <option value="CREDIT">CREDIT</option>
                  </Select>

                  <Input
                    aria-label={`Line ${idx + 1} amount USD`}
                    placeholder="0.00"
                    inputMode="decimal"
                    className="text-right tabular-nums"
                    value={line.amount}
                    onChange={(e) => updateLine(line.key, { amount: e.target.value })}
                    required
                  />

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeLine(line.key)}
                    disabled={lines.length <= 2}
                    aria-label={`Remove line ${idx + 1}`}
                    className="min-h-10 justify-self-end sm:w-10 sm:px-0"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-4 tabular-nums">
              <span>
                Preview Debits: <strong>{formatCentsUsd(preview.debit)}</strong>
              </span>
              <span>
                Preview Credits: <strong>{formatCentsUsd(preview.credit)}</strong>
              </span>
              <span>
                Difference: <strong>{formatCentsUsd(preview.diff)}</strong>
              </span>
            </div>
            <Badge variant={preview.validation.badge}>{preview.validation.label}</Badge>
          </div>

          {feedback && (
            <div
              role="status"
              aria-live="polite"
              className={
                feedback.type === 'success'
                  ? 'rounded-md border border-[var(--success-border)] bg-[var(--success-bg)] px-3.5 py-2.5 text-sm text-[var(--success-fg)]'
                  : 'rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-sm text-[var(--danger-fg)]'
              }
            >
              <p className="font-medium">{feedback.message}</p>
              {feedback.correlationId && (
                <p className="mt-0.5 text-xs opacity-85 tabular-nums">
                  Correlation ID: {feedback.correlationId}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[var(--fg-muted)]">{preview.validation.detail}</p>
            <Button type="submit" isLoading={isSubmitting} disabled={!preview.canSubmit}>
              Post Journal
            </Button>
          </div>
        </form>
      </section>

      {/* Transaction History Table */}
      <section
        aria-labelledby="journal-history-heading"
        className="rounded-lg border border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="border-b border-[var(--border-subtle)] px-5 py-3.5">
          <h2 id="journal-history-heading" className="text-base font-semibold tracking-tight">
            Posted Journals
          </h2>
          <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
            Immutable double-entry records. Select a row to inspect debit and credit lines.
          </p>
        </div>

        {journals.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-[var(--fg-muted)]">
            No journals posted yet. Use the form above or submit a simulated payment in Payment Lab.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-raised)] text-xs font-medium text-[var(--fg-muted)]">
                  <th className="px-4 py-2.5">Reference</th>
                  <th className="px-4 py-2.5">Source</th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5 text-right">Debit (USD)</th>
                  <th className="px-4 py-2.5 text-right">Credit (USD)</th>
                  <th className="px-4 py-2.5">Created (UTC)</th>
                  <th className="px-4 py-2.5 text-right">Lines</th>
                </tr>
              </thead>
              <tbody>
                {journals.map((j) => {
                  const isExpanded = expandedJournalId === j.id;
                  return (
                    <React.Fragment key={j.id}>
                      <tr className="border-b border-[var(--border-subtle)] hover:bg-[var(--surface-raised)]/60">
                        <td className="px-4 py-2.5 font-mono text-xs font-medium">
                          {j.reference}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge variant={j.sourceType === 'PAYMENT' ? 'info' : 'neutral'}>
                            {j.sourceType}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-[var(--fg)]">{j.description}</td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                          {formatCentsUsd(j.totalDebitCents)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                          {formatCentsUsd(j.totalCreditCents)}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-[var(--fg-muted)] tabular-nums">
                          {j.createdAt.replace('T', ' ').slice(0, 19)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedJournalId(isExpanded ? null : j.id)}
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{j.lines.length} lines</span>
                          </Button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="border-b border-[var(--border)] bg-[var(--surface-raised)]/40">
                          <td colSpan={7} className="px-6 py-3">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="text-[var(--fg-muted)]">
                                  <th className="py-1 text-left font-medium">#</th>
                                  <th className="py-1 text-left font-medium">Account</th>
                                  <th className="py-1 text-right font-medium">Debit</th>
                                  <th className="py-1 text-right font-medium">Credit</th>
                                </tr>
                              </thead>
                              <tbody>
                                {j.lines.map((l) => (
                                  <tr key={l.id} className="border-t border-[var(--border-subtle)]">
                                    <td className="py-1.5 tabular-nums text-[var(--fg-muted)]">
                                      {l.lineNumber}
                                    </td>
                                    <td className="py-1.5">
                                      {l.accountCode} — {l.accountName}
                                    </td>
                                    <td className="py-1.5 text-right tabular-nums">
                                      {l.debitCents > 0 ? formatCentsUsd(l.debitCents) : '—'}
                                    </td>
                                    <td className="py-1.5 text-right tabular-nums">
                                      {l.creditCents > 0 ? formatCentsUsd(l.creditCents) : '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
