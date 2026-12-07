import type { Environment } from '@/core/application/ports';
import { normalizeName } from '@/core/domain/names';
import { AppError } from '@/core/domain/errors';
import { schemaV1 } from './schema';
import type { SqliteDriver } from './executor';

const seed = {
  expense: [
    ['Продукты', 'shopping-basket', 'green'],
    ['Кафе', 'utensils', 'amber'],
    ['Транспорт', 'car', 'blue'],
    ['Дом', 'house', 'purple'],
    ['Здоровье', 'heart-pulse', 'pink'],
    ['Покупки', 'shopping-bag', 'purple'],
    ['Развлечения', 'gamepad-2', 'teal'],
    ['Другое', 'shapes', 'gray'],
  ],
  income: [
    ['Зарплата', 'wallet', 'green'],
    ['Подарки', 'gift', 'pink'],
    ['Подработка', 'briefcase', 'blue'],
    ['Проценты', 'landmark', 'teal'],
    ['Возвраты', 'rotate-ccw', 'amber'],
    ['Другое', 'shapes', 'gray'],
  ],
} as const;

export async function initializeDatabase(driver: SqliteDriver, env: Environment): Promise<void> {
  await driver.execAsync(
    'PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;',
  );
  await driver.execAsync(
    'CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY,checksum TEXT NOT NULL,applied_at TEXT NOT NULL) STRICT;',
  );
  const version = await driver.getFirstAsync<{ version: number; checksum: string }>(
    'SELECT version,checksum FROM schema_migrations ORDER BY version DESC LIMIT 1',
  );
  const checksum = await env.hash(schemaV1);
  if (version && (version.version !== 1 || version.checksum !== checksum)) {
    throw new AppError(
      'STORAGE',
      'Версия данных не поддерживается. Обновите приложение; данные сохранены.',
    );
  }
  if (!version) {
    await driver.withTransactionAsync(async () => {
      await driver.execAsync(schemaV1);
      const now = env.now().iso;
      for (const type of ['expense', 'income'] as const) {
        for (const [name, icon, color] of seed[type]) {
          const fallback = name === 'Другое';
          await driver.runAsync(
            'INSERT INTO categories VALUES(?,?,?,?,?,?,?,1,?,?)',
            fallback ? `fallback-${type}` : env.id(),
            type,
            name,
            normalizeName(name),
            icon,
            color,
            fallback ? 1 : 0,
            now,
            now,
          );
        }
      }
      await driver.runAsync('INSERT INTO settings VALUES(?,?)', 'theme', JSON.stringify('system'));
      await driver.runAsync('INSERT INTO schema_migrations VALUES(1,?,?)', checksum, now);
    });
  }
  // An undo action never survives a process restart; retain only the bank tombstone.
  await driver.runAsync('DELETE FROM operations WHERE deleted_at IS NOT NULL');
  const violation = await driver.getFirstAsync('PRAGMA foreign_key_check');
  if (violation)
    throw new AppError(
      'STORAGE',
      'Не удалось проверить данные. База сохранена для восстановления.',
    );
}
