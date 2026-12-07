import type { Database, SqlConnection, SqlValue } from '@/core/application/ports';

export interface SqliteDriver {
  execAsync(sql: string): Promise<void>;
  getAllAsync<T>(sql: string, ...params: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...params: SqlValue[]): Promise<T | null>;
  runAsync(sql: string, ...params: SqlValue[]): Promise<{ changes: number }>;
  withTransactionAsync(work: () => Promise<void>): Promise<void>;
  prepareAsync?(sql: string): Promise<{
    executeAsync(...params: SqlValue[]): Promise<{ changes: number }>;
    finalizeAsync(): Promise<void>;
  }>;
}

/** Owns the connection: all reads and writes share the same FIFO queue. */
export class SqliteExecutor implements Database {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly connection: SqlConnection;
  private readonly statements = new Map<
    string,
    Awaited<ReturnType<NonNullable<SqliteDriver['prepareAsync']>>>
  >();

  constructor(private readonly driver: SqliteDriver) {
    this.connection = {
      all: <T>(sql: string, params: readonly SqlValue[] = []) =>
        driver.getAllAsync<T>(sql, ...params),
      first: <T>(sql: string, params: readonly SqlValue[] = []) =>
        driver.getFirstAsync<T>(sql, ...params),
      run: async (sql, params = []) => {
        if (!driver.prepareAsync || (!this.statements.has(sql) && this.statements.size >= 32))
          return driver.runAsync(sql, ...params);
        let statement = this.statements.get(sql);
        if (!statement) {
          statement = await driver.prepareAsync(sql);
          this.statements.set(sql, statement);
        }
        return statement.executeAsync(...params);
      },
    };
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(async () => {
      try {
        return await work();
      } finally {
        const statements = [...this.statements.values()];
        this.statements.clear();
        // Cleanup must neither hide a transaction error nor report a committed write as failed.
        await Promise.allSettled(statements.map((statement) => statement.finalizeAsync()));
      }
    });
    this.queue = result.catch(() => undefined);
    return result;
  }

  read<T>(work: (connection: SqlConnection) => Promise<T>): Promise<T> {
    return this.enqueue(() => work(this.connection));
  }

  write<T>(work: (connection: SqlConnection) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      let result!: T;
      await this.driver.withTransactionAsync(async () => {
        result = await work(this.connection);
      });
      return result;
    });
  }
}
