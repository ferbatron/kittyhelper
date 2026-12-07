import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import type { Environment, SqlValue } from '../../src/core/application/ports';
import { initializeDatabase } from '../../src/infrastructure/database/initialize';
import { SqliteExecutor, type SqliteDriver } from '../../src/infrastructure/database/executor';
import { FinanceService } from '../../src/modules/finance/application/finance-service';
import { SqlFinanceRepository } from '../../src/modules/finance/infrastructure/sql-finance-repository';
import { HabitsService } from '../../src/modules/habits/application/habits-service';
import { SqlHabitsRepository } from '../../src/modules/habits/infrastructure/sql-habits-repository';
import { ImportService } from '../../src/modules/bank-import/application/import-service';
import { SqlBankRepository } from '../../src/modules/bank-import/infrastructure/sql-bank-repository';

export class TestDriver implements SqliteDriver {
  readonly raw = new DatabaseSync(':memory:');
  async execAsync(sql: string) {
    this.raw.exec(sql);
  }
  async getAllAsync<T>(sql: string, ...params: SqlValue[]) {
    return this.raw.prepare(sql).all(...params) as T[];
  }
  async getFirstAsync<T>(sql: string, ...params: SqlValue[]) {
    return (this.raw.prepare(sql).get(...params) as T) ?? null;
  }
  async runAsync(sql: string, ...params: SqlValue[]) {
    return { changes: Number(this.raw.prepare(sql).run(...params).changes) };
  }
  async withTransactionAsync(work: () => Promise<void>) {
    this.raw.exec('BEGIN');
    try {
      await work();
      this.raw.exec('COMMIT');
    } catch (error) {
      this.raw.exec('ROLLBACK');
      throw error;
    }
  }
}
export async function fixture() {
  let sequence = 0;
  let today = '2026-03-10';
  const env: Environment = {
    id: () => `id-${++sequence}`,
    monotonic: () => performance.now(),
    hash: async (value) => createHash('sha256').update(value).digest('hex'),
    now: () => ({
      today,
      iso: `${today}T12:00:00.000Z`,
      time: '15:00:00',
      timezone: 'Europe/Moscow',
    }),
  };
  const driver = new TestDriver();
  await initializeDatabase(driver, env);
  const db = new SqliteExecutor(driver);
  const finance = new FinanceService(
    {
      read: (work) => db.read((sql) => work(new SqlFinanceRepository(sql))),
      write: (work) => db.write((sql) => work(new SqlFinanceRepository(sql))),
    },
    env,
  );
  const habits = new HabitsService(
    {
      read: (work) => db.read((sql) => work(new SqlHabitsRepository(sql))),
      write: (work) => db.write((sql) => work(new SqlHabitsRepository(sql))),
    },
    env,
  );
  const imports = new ImportService(
    {
      read: (work) => db.read((sql) => work(new SqlBankRepository(sql))),
      write: (work) => db.write((sql) => work(new SqlBankRepository(sql))),
    },
    env,
  );
  return {
    driver,
    db,
    env,
    finance,
    habits,
    imports,
    command: () => ({ commandId: env.id() }),
    setToday: (value: string) => {
      today = value;
    },
    close: () => {
      finance.dispose();
      driver.raw.close();
    },
  };
}
