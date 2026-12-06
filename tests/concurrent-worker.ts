import { parentPort, workerData } from 'worker_threads';
import { openDatabase } from '@/server/db/connection';
import { simulatePayment } from '@/server/payments/service';

interface WorkerPayload {
  dbPath: string;
  amount: string;
  reference: string;
  idempotencyKey: string;
  barrierBuffer: SharedArrayBuffer;
}

const data = workerData as WorkerPayload;
const view = new Int32Array(data.barrierBuffer);

const db = openDatabase(data.dbPath);

// Signal ready and wait at barrier so all OS threads contend simultaneously
Atomics.add(view, 0, 1);
Atomics.notify(view, 0);
Atomics.wait(view, 1, 0);

try {
  const result = simulatePayment(db, {
    amount: data.amount,
    reference: data.reference,
    idempotencyKey: data.idempotencyKey,
  });
  parentPort?.postMessage({
    ok: true,
    idempotentReplay: result.idempotentReplay,
    paymentId: result.payment.id,
    journalId: result.journal.id,
  });
} catch (err) {
  parentPort?.postMessage({
    ok: false,
    error: err instanceof Error ? err.message : String(err),
  });
} finally {
  db.close();
}
