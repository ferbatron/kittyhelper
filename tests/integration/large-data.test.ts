import { performance } from 'node:perf_hooks';
import { fixture } from '../helpers/database';

test('100,000 financial operations: exact totals, keyset pages, index-backed range query', async () => {
  const f = await fixture();
  try {
    const insert = f.driver.raw.prepare(
      "INSERT INTO operations(id,type,amount_minor,category_id,local_date,local_time,date_precision,origin,created_at,updated_at) VALUES(?,'expense',99999999999,'fallback-expense','2026-03-01','12:00:00','second','manual','now','now')",
    );
    f.driver.raw.exec('BEGIN');
    for (let index = 0; index < 100_000; index++)
      insert.run(`bulk-${String(index).padStart(6, '0')}`);
    f.driver.raw.exec('COMMIT');
    const period = { from: '2026-03-01', to: '2026-03-10' };
    const started = performance.now();
    const stats = await f.finance.statistics(period, 'expense');
    expect(stats.expense).toBe('9999999999900000');
    expect(stats.count).toBe(100_000);
    const page = await f.finance.operations({ period });
    const next = await f.finance.operations({ period, cursor: page.nextCursor });
    expect(page.rows).toHaveLength(50);
    expect(next.rows).toHaveLength(50);
    expect(new Set([...page.rows, ...next.rows].map((row) => row.id)).size).toBe(100);
    const plan = f.driver.raw
      .prepare(
        "EXPLAIN QUERY PLAN SELECT id FROM operations WHERE deleted_at IS NULL AND local_date BETWEEN ? AND ? ORDER BY local_date DESC,COALESCE(local_time,'') DESC,id DESC LIMIT 51",
      )
      .all(period.from, period.to);
    expect(plan.some((row) => String(row.detail).includes('operations_period'))).toBe(true);
    // A generous regression ceiling, not a claimed physical-device benchmark.
    expect(performance.now() - started).toBeLessThan(5000);
  } finally {
    f.close();
  }
});
