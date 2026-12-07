export type SqlValue = string | number | null;

export interface SqlConnection {
  all<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  first<T>(sql: string, params?: readonly SqlValue[]): Promise<T | null>;
  run(sql: string, params?: readonly SqlValue[]): Promise<{ changes: number }>;
}

export interface Database {
  read<T>(work: (connection: SqlConnection) => Promise<T>): Promise<T>;
  write<T>(work: (connection: SqlConnection) => Promise<T>): Promise<T>;
}

export interface Environment {
  id(): string;
  monotonic(): number;
  hash(value: string): Promise<string>;
  now(): { iso: string; today: string; time: string; timezone: string };
}

export interface CommandContext {
  commandId: string;
}
