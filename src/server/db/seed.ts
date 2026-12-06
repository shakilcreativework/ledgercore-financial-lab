import type Database from 'better-sqlite3';

export interface SeedAccount {
  id: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  normalBalance: 'DEBIT' | 'CREDIT';
}

export const CORE_ACCOUNTS: readonly SeedAccount[] = [
  { id: 'acct_cash', code: '1000', name: 'Cash', type: 'ASSET', normalBalance: 'DEBIT' },
  {
    id: 'acct_ap',
    code: '2000',
    name: 'Accounts Payable',
    type: 'LIABILITY',
    normalBalance: 'CREDIT',
  },
  { id: 'acct_equity', code: '3000', name: 'Equity', type: 'EQUITY', normalBalance: 'CREDIT' },
  { id: 'acct_revenue', code: '4000', name: 'Revenue', type: 'REVENUE', normalBalance: 'CREDIT' },
  { id: 'acct_expense', code: '5000', name: 'Expense', type: 'EXPENSE', normalBalance: 'DEBIT' },
];

export function seedAccounts(db: Database.Database): void {
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO accounts (id, code, name, type, normal_balance, created_at)
    VALUES (@id, @code, @name, @type, @normalBalance, @createdAt)
  `);

  const insertAll = db.transaction(() => {
    for (const acct of CORE_ACCOUNTS) {
      stmt.run({
        id: acct.id,
        code: acct.code,
        name: acct.name,
        type: acct.type,
        normalBalance: acct.normalBalance,
        createdAt: now,
      });
    }
  });

  insertAll();
}
