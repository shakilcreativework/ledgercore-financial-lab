import fs from 'fs';
import os from 'os';
import path from 'path';
import { Worker } from 'worker_threads';
import { buildSync } from 'esbuild';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '@/server/db/connection';
import { getLedgerSummary } from '@/server/ledger/service';

describe('Genuine multi-threaded concurrent payment verification', () => {
  let tempDir: string;
  let dbPath: string;
  let workerBundlePath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgercore-concurrent-'));
    dbPath = path.join(tempDir, 'concurrent.db');
    workerBundlePath = path.join(tempDir, 'worker.cjs');

    // Initialize schema and seed accounts before workers start
    const db = openDatabase(dbPath);
    db.close();

    // Bundle worker TypeScript (resolving @/ aliases) for Node worker_threads
    buildSync({
      entryPoints: [path.resolve(__dirname, './concurrent-worker.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: workerBundlePath,
      external: ['better-sqlite3'],
      alias: {
        '@': path.resolve(__dirname, '../src'),
      },
    });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('guarantees exactly one financial effect when 4 OS worker threads race on the same idempotency key', async () => {
    const workerCount = 4;
    const barrierBuffer = new SharedArrayBuffer(8);
    const view = new Int32Array(barrierBuffer);

    const promises = Array.from({ length: workerCount }, () => {
      return new Promise<{
        ok: boolean;
        idempotentReplay?: boolean;
        paymentId?: string;
        journalId?: string;
        error?: string;
      }>((resolve, reject) => {
        const w = new Worker(workerBundlePath, {
          env: { NODE_PATH: path.resolve(__dirname, '../node_modules') },
          workerData: {
            dbPath,
            amount: '150.00',
            reference: 'Concurrent Worker Payment',
            idempotencyKey: 'worker-race-key-01',
            barrierBuffer,
          },
        });
        w.on('message', resolve);
        w.on('error', reject);
      });
    });

    // Wait until all 4 workers are initialized and parked at the barrier
    while (Atomics.load(view, 0) < workerCount) {
      await new Promise((r) => setTimeout(r, 10));
    }

    // Release all 4 OS threads simultaneously
    Atomics.store(view, 1, 1);
    Atomics.notify(view, 1, workerCount);

    const results = await Promise.all(promises);

    expect(results.every((r) => r.ok)).toBe(true);
    const fresh = results.filter((r) => r.idempotentReplay === false);
    const replays = results.filter((r) => r.idempotentReplay === true);

    expect(fresh).toHaveLength(1);
    expect(replays).toHaveLength(3);

    const uniquePaymentIds = new Set(results.map((r) => r.paymentId));
    const uniqueJournalIds = new Set(results.map((r) => r.journalId));
    expect(uniquePaymentIds.size).toBe(1);
    expect(uniqueJournalIds.size).toBe(1);

    const verifyDb = openDatabase(dbPath);
    try {
      const paymentCount = (
        verifyDb.prepare(`SELECT COUNT(*) AS cnt FROM payments`).get() as { cnt: number }
      ).cnt;
      const journalCount = (
        verifyDb.prepare(`SELECT COUNT(*) AS cnt FROM journals`).get() as { cnt: number }
      ).cnt;
      const lineCount = (
        verifyDb.prepare(`SELECT COUNT(*) AS cnt FROM journal_lines`).get() as { cnt: number }
      ).cnt;
      const summary = getLedgerSummary(verifyDb);

      expect(paymentCount).toBe(1);
      expect(journalCount).toBe(1);
      expect(lineCount).toBe(2);
      expect(summary.totalDebitCents).toBe(15000);
      expect(summary.totalCreditCents).toBe(15000);
      expect(summary.balanceDifferenceCents).toBe(0);
    } finally {
      verifyDb.close();
    }
  });
});
