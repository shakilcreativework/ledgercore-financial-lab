import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { createJournalSchema } from '@/lib/validation';
import { MonetaryValidationError } from '@/lib/money';
import { getAppDatabase } from '@/server/db/connection';
import { DomainError } from '@/server/errors';
import { getLedgerSummary, listAccounts, listJournals, postJournal } from '@/server/ledger/service';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const db = getAppDatabase();
    return NextResponse.json({
      accounts: listAccounts(db),
      summary: getLedgerSummary(db),
      journals: listJournals(db),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load ledger.' },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const correlationId = crypto.randomUUID();
  try {
    const body: unknown = await request.json();
    const parsed = createJournalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid journal payload.',
          code: 'VALIDATION_ERROR',
          correlationId,
          issues: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const db = getAppDatabase();
    const result = postJournal(db, parsed.data, correlationId);
    return NextResponse.json(
      {
        journal: result.journal,
        summary: getLedgerSummary(db),
        correlationId: result.correlationId,
      },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json(
        { error: err.message, code: err.code, correlationId },
        { status: err.statusCode },
      );
    }
    if (err instanceof MonetaryValidationError) {
      return NextResponse.json(
        { error: err.message, code: 'MONETARY_VALIDATION_ERROR', correlationId },
        { status: 400 },
      );
    }
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Unexpected server error.',
        code: 'INTERNAL_ERROR',
        correlationId,
      },
      { status: 500 },
    );
  }
}
