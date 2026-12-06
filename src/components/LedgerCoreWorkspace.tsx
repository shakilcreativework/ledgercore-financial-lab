'use client';

import * as React from 'react';
import { BookOpen, FlaskConical, Scale } from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { LedgerSection } from '@/features/ledger/LedgerSection';
import { PaymentLabSection } from '@/features/payment-lab/PaymentLabSection';
import { ReconciliationSection } from '@/features/reconciliation/ReconciliationSection';
import type {
  AccountDTO,
  AuditEventDTO,
  JournalDTO,
  LedgerSummaryDTO,
  PaymentDTO,
  ReconciliationReportDTO,
} from '@/features/types';
import { cn } from '@/lib/cn';

type TabId = 'ledger' | 'payment-lab' | 'reconciliation';

interface LedgerCoreWorkspaceProps {
  initialAccounts: AccountDTO[];
  initialSummary: LedgerSummaryDTO;
  initialJournals: JournalDTO[];
  initialPayments: PaymentDTO[];
  initialReconciliation: ReconciliationReportDTO;
  initialAuditEvents: AuditEventDTO[];
}

export function LedgerCoreWorkspace({
  initialAccounts,
  initialSummary,
  initialJournals,
  initialPayments,
  initialReconciliation,
  initialAuditEvents,
}: LedgerCoreWorkspaceProps) {
  const [activeTab, setActiveTab] = React.useState<TabId>('ledger');
  const [accounts, setAccounts] = React.useState<AccountDTO[]>(initialAccounts);
  const [summary, setSummary] = React.useState<LedgerSummaryDTO>(initialSummary);
  const [journals, setJournals] = React.useState<JournalDTO[]>(initialJournals);
  const [payments, setPayments] = React.useState<PaymentDTO[]>(initialPayments);
  const [reconciliation, setReconciliation] =
    React.useState<ReconciliationReportDTO>(initialReconciliation);
  const [auditEvents, setAuditEvents] = React.useState<AuditEventDTO[]>(initialAuditEvents);

  const refreshAll = React.useCallback(async () => {
    const [ledgerRes, paymentsRes, reconRes] = await Promise.all([
      fetch('/api/ledger', { cache: 'no-store' }),
      fetch('/api/payments', { cache: 'no-store' }),
      fetch('/api/reconciliation', { cache: 'no-store' }),
    ]);

    if (ledgerRes.ok) {
      const l = (await ledgerRes.json()) as {
        accounts: AccountDTO[];
        summary: LedgerSummaryDTO;
        journals: JournalDTO[];
      };
      setAccounts(l.accounts);
      setSummary(l.summary);
      setJournals(l.journals);
    }

    if (paymentsRes.ok) {
      const p = (await paymentsRes.json()) as { payments: PaymentDTO[] };
      setPayments(p.payments);
    }

    if (reconRes.ok) {
      const r = (await reconRes.json()) as {
        reconciliation: ReconciliationReportDTO;
        auditEvents: AuditEventDTO[];
      };
      setReconciliation(r.reconciliation);
      setAuditEvents(r.auditEvents);
    }
  }, []);

  const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'ledger', label: 'Ledger', icon: <BookOpen className="h-4 w-4" aria-hidden="true" /> },
    {
      id: 'payment-lab',
      label: 'Payment Lab',
      icon: <FlaskConical className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'reconciliation',
      label: 'Reconciliation & Audit',
      icon: <Scale className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = tabs[(idx + 1) % tabs.length];
      if (next) setActiveTab(next.id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
      if (prev) setActiveTab(prev.id);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--fg)]">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight">LedgerCore</h1>
              <span className="rounded border border-[var(--border)] bg-[var(--surface-raised)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--fg-muted)]">
                USD · Local Lab
              </span>
            </div>
            <p className="text-xs text-[var(--fg-muted)]">
              Double-entry accounting, ACID transactions, idempotency &amp; reconciliation
            </p>
          </div>
          <ThemeToggle />
        </div>

        <nav
          aria-label="Workspace sections"
          className="mx-auto max-w-6xl px-4 sm:px-6"
          role="tablist"
        >
          <div className="flex gap-1 overflow-x-auto">
            {tabs.map((tab, idx) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  aria-controls={`panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-2 border-b-2 px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors cursor-pointer',
                    selected
                      ? 'border-[var(--primary)] text-[var(--fg)]'
                      : 'border-transparent text-[var(--fg-muted)] hover:text-[var(--fg)]',
                  )}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div
          id="panel-ledger"
          role="tabpanel"
          aria-labelledby="tab-ledger"
          hidden={activeTab !== 'ledger'}
        >
          {activeTab === 'ledger' && (
            <LedgerSection
              accounts={accounts}
              summary={summary}
              journals={journals}
              onRefresh={refreshAll}
            />
          )}
        </div>

        <div
          id="panel-payment-lab"
          role="tabpanel"
          aria-labelledby="tab-payment-lab"
          hidden={activeTab !== 'payment-lab'}
        >
          {activeTab === 'payment-lab' && (
            <PaymentLabSection payments={payments} onRefresh={refreshAll} />
          )}
        </div>

        <div
          id="panel-reconciliation"
          role="tabpanel"
          aria-labelledby="tab-reconciliation"
          hidden={activeTab !== 'reconciliation'}
        >
          {activeTab === 'reconciliation' && (
            <ReconciliationSection
              reconciliation={reconciliation}
              auditEvents={auditEvents}
              onRefresh={refreshAll}
            />
          )}
        </div>
      </main>
    </div>
  );
}
