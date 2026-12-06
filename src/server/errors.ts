export class DomainError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = 'DomainError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class ValidationDomainError extends DomainError {
  constructor(message: string, code = 'VALIDATION_ERROR') {
    super(message, 400, code);
    this.name = 'ValidationDomainError';
  }
}

export class UnbalancedJournalError extends DomainError {
  constructor(debitCents: number, creditCents: number) {
    super(
      `Journal is unbalanced: debits (${debitCents} cents) do not equal credits (${creditCents} cents).`,
      422,
      'UNBALANCED_JOURNAL',
    );
    this.name = 'UnbalancedJournalError';
  }
}

export class DuplicateReferenceError extends DomainError {
  constructor(reference: string) {
    super(`A journal with reference "${reference}" already exists.`, 409, 'DUPLICATE_REFERENCE');
    this.name = 'DuplicateReferenceError';
  }
}

export class IdempotencyConflictError extends DomainError {
  constructor(idempotencyKey: string) {
    super(
      `Idempotency key "${idempotencyKey}" was already used with different payment parameters.`,
      409,
      'IDEMPOTENCY_CONFLICT',
    );
    this.name = 'IdempotencyConflictError';
  }
}

export class SimulatedTransactionFailureError extends DomainError {
  constructor() {
    super(
      'Simulated failure injected after first journal line insertion; transaction rolled back.',
      500,
      'SIMULATED_FAILURE_ROLLED_BACK',
    );
    this.name = 'SimulatedTransactionFailureError';
  }
}
