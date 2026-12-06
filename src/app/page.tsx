import { LedgerCoreWorkspace } from '@/components/LedgerCoreWorkspace';
import { listAuditEvents } from '@/server/audit/service';
import { getAppDatabase } from '@/server/db/connection';
import { getLedgerSummary, listAccounts, listJournals } from '@/server/ledger/service';
import { listPayments } from '@/server/payments/service';
import { runReconciliation } from '@/server/reconciliation/service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default function HomePage() {
  const db = getAppDatabase();

  return (
    <LedgerCoreWorkspace
      initialAccounts={listAccounts(db)}
      initialSummary={getLedgerSummary(db)}
      initialJournals={listJournals(db)}
      initialPayments={listPayments(db)}
      initialReconciliation={runReconciliation(db)}
      initialAuditEvents={listAuditEvents(db)}
    />
  );
}
