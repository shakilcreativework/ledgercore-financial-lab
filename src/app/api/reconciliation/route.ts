import { NextResponse } from 'next/server';
import { listAuditEvents } from '@/server/audit/service';
import { getAppDatabase } from '@/server/db/connection';
import { runReconciliation } from '@/server/reconciliation/service';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const db = getAppDatabase();
    return NextResponse.json({
      reconciliation: runReconciliation(db),
      auditEvents: listAuditEvents(db),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to run reconciliation.' },
      { status: 500 },
    );
  }
}
