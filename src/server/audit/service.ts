import crypto from 'crypto';
import type Database from 'better-sqlite3';

export type AuditOutcome = 'COMMITTED' | 'REJECTED' | 'REPLAYED' | 'CONFLICT' | 'ROLLED_BACK';

export interface AuditEventInput {
  correlationId: string;
  eventType: string;
  outcome: AuditOutcome;
  requestReference?: string | null;
  idempotencyKey?: string | null;
  details?: Record<string, unknown>;
  reason?: string | null;
}

export interface AuditEventRecord {
  id: string;
  correlationId: string;
  eventType: string;
  outcome: AuditOutcome;
  requestReference: string | null;
  idempotencyKey: string | null;
  details: Record<string, unknown>;
  reason: string | null;
  createdAt: string;
}

export function recordAuditEvent(db: Database.Database, input: AuditEventInput): AuditEventRecord {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const detailsJson = JSON.stringify(input.details ?? {});

  db.prepare(
    `
    INSERT INTO audit_events (
      id, correlation_id, event_type, outcome,
      request_reference, idempotency_key, details_json, reason, created_at
    ) VALUES (
      @id, @correlationId, @eventType, @outcome,
      @requestReference, @idempotencyKey, @detailsJson, @reason, @createdAt
    )
  `,
  ).run({
    id,
    correlationId: input.correlationId,
    eventType: input.eventType,
    outcome: input.outcome,
    requestReference: input.requestReference ?? null,
    idempotencyKey: input.idempotencyKey ?? null,
    detailsJson,
    reason: input.reason ?? null,
    createdAt,
  });

  return {
    id,
    correlationId: input.correlationId,
    eventType: input.eventType,
    outcome: input.outcome,
    requestReference: input.requestReference ?? null,
    idempotencyKey: input.idempotencyKey ?? null,
    details: input.details ?? {},
    reason: input.reason ?? null,
    createdAt,
  };
}

interface RawAuditRow {
  id: string;
  correlation_id: string;
  event_type: string;
  outcome: AuditOutcome;
  request_reference: string | null;
  idempotency_key: string | null;
  details_json: string;
  reason: string | null;
  created_at: string;
}

export function listAuditEvents(db: Database.Database, limit = 100): AuditEventRecord[] {
  const rows = db
    .prepare(
      `
      SELECT id, correlation_id, event_type, outcome, request_reference,
             idempotency_key, details_json, reason, created_at
      FROM audit_events
      ORDER BY created_at DESC, rowid DESC
      LIMIT ?
    `,
    )
    .all(limit) as RawAuditRow[];

  return rows.map((row) => ({
    id: row.id,
    correlationId: row.correlation_id,
    eventType: row.event_type,
    outcome: row.outcome,
    requestReference: row.request_reference,
    idempotencyKey: row.idempotency_key,
    details: JSON.parse(row.details_json) as Record<string, unknown>,
    reason: row.reason,
    createdAt: row.created_at,
  }));
}
