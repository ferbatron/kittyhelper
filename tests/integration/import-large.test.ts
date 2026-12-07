import { performance } from 'node:perf_hooks';
import { fixture } from '../helpers/database';
import { detectMapping } from '../../src/modules/bank-import/domain/bank-event';

test('50,000 imported transactions retain count and identity on a second import', async () => {
  const f = await fixture();
  try {
    const started = performance.now();
    const headers = [
      'Дата операции',
      'Сумма платежа',
      'Валюта платежа',
      'Категория',
      'Описание',
      'Статус',
      'ID операции',
    ];
    const rows = Array.from({ length: 50_000 }, (_, index) => [
      '01.03.2026 12:00:00',
      '-1,01',
      'RUB',
      'Тестовая категория',
      `Synthetic store ${index}`,
      'OK',
      `bank-${index}`,
    ]);
    const file = {
      name: 'large-synthetic.csv',
      sha256: 'synthetic',
      table: { headers, rows },
      cleanup: () => undefined,
    };
    const sources = { Основной: { id: 'source-large', name: 'Synthetic bank' } };
    const preview = await f.imports.prepare(file, detectMapping(headers), sources);
    const result = await f.imports.commit(preview, f.command());
    expect(result.createdOperations).toBe(50_000);
    expect(result.createdCategories).toBe(1);
    f.imports.cancel(preview.id);
    const repeat = await f.imports.prepare(file, detectMapping(headers), sources);
    expect(repeat.rows.every((row) => row.state === 'duplicate')).toBe(true);
    const stats = await f.finance.statistics({ from: '2026-03-01', to: '2026-03-10' }, 'expense');
    expect(stats.count).toBe(50_000);
    expect(stats.expense).toBe('5050000');
    console.info(
      `Synthetic 50k import + repeat + aggregates: ${Math.round(performance.now() - started)} ms (host SQLite, not a mobile benchmark)`,
    );
  } finally {
    f.close();
  }
}, 120_000);
