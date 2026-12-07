import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import { z } from 'zod';
import { SqliteExecutor } from '@/infrastructure/database/executor';
import { initializeDatabase } from '@/infrastructure/database/initialize';
import { environment } from '@/infrastructure/platform/environment';
import { nativePlatform } from '@/infrastructure/platform/native';
import { ReminderCoordinator } from '@/infrastructure/notifications/reminders';
import { cleanImportCache } from '@/infrastructure/files/import-file';
import { FinanceService } from '@/modules/finance/application/finance-service';
import { SqlFinanceRepository } from '@/modules/finance/infrastructure/sql-finance-repository';
import { HabitsService } from '@/modules/habits/application/habits-service';
import { SqlHabitsRepository } from '@/modules/habits/infrastructure/sql-habits-repository';
import { ImportService } from '@/modules/bank-import/application/import-service';
import { SqlBankRepository } from '@/modules/bank-import/infrastructure/sql-bank-repository';
import type { FinanceClient } from '@/modules/finance/application/contracts';
import type { HabitsClient } from '@/modules/habits/application/contracts';
import type { ImportClient } from '@/modules/bank-import/application/contracts';
import type { Environment } from '@/core/application/ports';

export type ThemeMode = 'system' | 'light' | 'dark';
export interface Application {
  finance: FinanceClient;
  habits: HabitsClient;
  imports: ImportClient;
  reminders: ReminderCoordinator;
  env: Environment;
  settings: { theme(): Promise<ThemeMode>; setTheme(mode: ThemeMode): Promise<void> };
}

let applicationPromise: Promise<Application> | undefined;

export function initializeApplication(): Promise<Application> {
  applicationPromise ??= createApplication().catch((error: unknown) => {
    applicationPromise = undefined;
    throw error;
  });
  return applicationPromise;
}

async function createApplication(): Promise<Application> {
  const driver = await SQLite.openDatabaseAsync('kittyhelper.db');
  await initializeDatabase(driver, environment);
  if (Platform.OS === 'ios' && nativePlatform) {
    await nativePlatform.excludeFromBackup(driver.databasePath.replace(/\/[^/]+$/, ''));
  }
  const db = new SqliteExecutor(driver);
  const finance = new FinanceService(
    {
      read: (work) => db.read((sql) => work(new SqlFinanceRepository(sql))),
      write: (work) => db.write((sql) => work(new SqlFinanceRepository(sql))),
    },
    environment,
  );
  const habits = new HabitsService(
    {
      read: (work) => db.read((sql) => work(new SqlHabitsRepository(sql))),
      write: (work) => db.write((sql) => work(new SqlHabitsRepository(sql))),
    },
    environment,
  );
  const imports = new ImportService(
    {
      read: (work) => db.read((sql) => work(new SqlBankRepository(sql))),
      write: (work) => db.write((sql) => work(new SqlBankRepository(sql))),
    },
    environment,
  );
  const reminders = new ReminderCoordinator(db);
  cleanImportCache();
  void reminders.refresh().catch(() => undefined);
  return {
    finance,
    habits,
    imports,
    reminders,
    env: environment,
    settings: {
      theme: () =>
        db.read(async (sql) => {
          const row = await sql.first<{ value: string }>(
            "SELECT value_json AS value FROM settings WHERE key='theme'",
          );
          return z.enum(['system', 'light', 'dark']).parse(row ? JSON.parse(row.value) : 'system');
        }),
      setTheme: (mode) =>
        db.write(async (sql) => {
          await sql.run("INSERT OR REPLACE INTO settings VALUES('theme',?)", [
            JSON.stringify(mode),
          ]);
        }),
    },
  };
}
