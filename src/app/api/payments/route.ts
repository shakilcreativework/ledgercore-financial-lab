import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { MonetaryValidationError } from '@/lib/money';
import { simulatePaymentSchema } from '@/lib/validation';
import { getAppDatabase } from '@/server/db/connection';
import { DomainError } from '@/server/errors';
import { listPayments, simulatePayment } from '@/server/payments/service';

export const runtime = 'nodejs';

function isLocalDemonstrationRequest(request: Request): boolean {
  if (process.env.LEDGERCORE_DISABLE_FAILURE_SIMULATION === 'true') {
    return false;
  }
  if (process.env.NODE_ENV !== 'production') {
    return true;
  }
  const host = request.headers.get('host') ?? '';
  return host.startsWith('localhost') || host.startsWith('127.0.0.1');
}

export async function GET() {
  try {
    const db = getAppDatabase();
    return NextResponse.json({ payments: listPayments(db) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load payments.' },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const correlationId = crypto.randomUUID();
  try {
    const body: unknown = await request.json();
    const parsed = simulatePaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid payment payload.',
          code: 'VALIDATION_ERROR',
          correlationId,
          issues: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    if (parsed.data.simulateFailureAfterFirstLine && !isLocalDemonstrationRequest(request)) {
      return NextResponse.json(
        {
          error: 'Simulated failure injection is restricted to local demonstration mode.',
          code: 'FAILURE_SIMULATION_DISABLED',
          correlationId,
        },
        { status: 403 },
      );
    }

    const db = getAppDatabase();
    const result = simulatePayment(db, parsed.data, correlationId);
    return NextResponse.json(
      {
        payment: result.payment,
        journal: result.journal,
        idempotentReplay: result.idempotentReplay,
        correlationId: result.correlationId,
      },
      { status: result.idempotentReplay ? 200 : 201 },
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
