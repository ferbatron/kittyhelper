import { fixture } from '../helpers/database';
import { detectMapping } from '../../src/modules/bank-import/domain/bank-event';

describe('transactional local clients', () => {
  let f: Awaited<ReturnType<typeof fixture>>;
  beforeEach(async () => {
    f = await fixture();
  });
  afterEach(() => f.close());
  const period = { from: '2026-03-01', to: '2026-03-10' };
  const input = {
    type: 'expense' as const,
    amountMinor: '125050',
    categoryId: 'fallback-expense',
    localDate: '2026-03-01',
    localTime: null,
    note: null,
  };
  test('commands are idempotent and revisions prevent overwrite', async () => {
    const command = f.command();
    const id = await f.finance.saveOperation(input, command);
    expect(await f.finance.saveOperation(input, command)).toBe(id);
    expect((await f.finance.operations({ period })).rows).toHaveLength(1);
    await expect(
      f.finance.saveOperation({ ...input, amountMinor: '2' }, command),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await f.finance.saveOperation(
      { ...input, id, expectedRevision: 1, amountMinor: '500' },
      f.command(),
    );
    await expect(
      f.finance.saveOperation({ ...input, id, expectedRevision: 1 }, f.command()),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    expect((await f.finance.statistics(period, 'expense')).expense).toBe('500');
  });
  test('deleting a category transfers operations atomically', async () => {
    const categoryId = await f.finance.saveCategory(
      { name: 'Кофе', type: 'expense', iconId: 'utensils', colorId: 'amber' },
      f.command(),
    );
    const id = await f.finance.saveOperation({ ...input, categoryId }, f.command());
    await expect(
      f.finance.deleteCategory(categoryId, 'fallback-income', 1, f.command()),
    ).rejects.toThrow();
    expect((await f.finance.operation(id)).categoryId).toBe(categoryId);
    await f.finance.deleteCategory(categoryId, 'fallback-expense', 1, f.command());
    expect((await f.finance.operation(id)).categoryId).toBe('fallback-expense');
  });
  test('undo restores a deleted operation only inside the four-second window', async () => {
    const id = await f.finance.saveOperation(input, f.command());
    await f.finance.deleteOperation(id, 1, f.command());
    await f.finance.restoreOperation(id, f.command());
    expect((await f.finance.operation(id)).amountMinor).toBe(input.amountMinor);
    const revision = (await f.finance.operation(id)).revision;
    await f.finance.deleteOperation(id, revision, f.command());
    const expired = f.env.monotonic() + 4100;
    f.env.monotonic = () => expired;
    await expect(f.finance.restoreOperation(id, f.command())).rejects.toThrow(
      'Время отмены истекло',
    );
    expect((await f.finance.operations({ period })).rows).toHaveLength(0);
  });
  test('failed write rolls back all rows and read cannot interleave with transaction', async () => {
    await expect(
      f.db.write(async (sql) => {
        await sql.run("INSERT INTO settings VALUES('temporary','1')");
        throw new Error('injected');
      }),
    ).rejects.toThrow('injected');
    expect(
      await f.db.read((sql) => sql.first("SELECT * FROM settings WHERE key='temporary'")),
    ).toBeNull();
    const events: string[] = [];
    await Promise.all([
      f.db.write(async () => {
        events.push('begin');
        await new Promise((resolve) => setTimeout(resolve, 5));
        events.push('commit');
      }),
      f.db.read(async () => {
        events.push('read');
      }),
    ]);
    expect(events).toEqual(['begin', 'commit', 'read']);
  });
  test('habit plan preserves past and already completed today', async () => {
    f.setToday('2026-03-01');
    const input = {
      name: 'Читать',
      iconId: 'book-open',
      colorId: 'purple',
      weekdaysMask: 127,
      reminder: { enabled: false as const },
    };
    const id = await f.habits.save(input, f.command());
    f.setToday('2026-03-10');
    await f.habits.setCompletion(id, '2026-03-10', true, f.command());
    await f.habits.setCompletion(id, '2026-03-10', true, f.command());
    await f.habits.save({ ...input, id, expectedRevision: 1, weekdaysMask: 1 }, f.command());
    expect((await f.habits.get(id)).overrides).toContain('2026-03-10');
    await f.habits.setCompletion(id, '2026-03-10', false, f.command());
    expect((await f.habits.get(id)).overrides).toContain('2026-03-10');
    await expect(f.habits.setCompletion(id, '2026-03-11', true, f.command())).rejects.toThrow();
    const stats = await f.habits.statistics(2026, id);
    expect(stats.completed).toBe(0);
    expect(stats.due).toBe(10);
    await f.habits.remove(id, 2, f.command());
    expect(await f.habits.list()).toHaveLength(0);
    expect(
      await f.db.read((sql) =>
        sql.first("SELECT id FROM system_effects WHERE kind='cancel_reminders'"),
      ),
    ).not.toBeNull();
  });
  const headers = [
    'Дата операции',
    'Сумма платежа',
    'Валюта платежа',
    'Категория',
    'Описание',
    'Статус',
    'ID операции',
  ];
  const source = { id: 'source', name: 'Т-Банк' };
  const file = (rows: string[][]) => ({
    name: 'operations.csv',
    sha256: 'hash',
    table: { headers, rows },
    cleanup: () => undefined,
  });
  const row = (id: string, amount = '-100,00') => [
    '01.03.2026 10:00:00',
    amount,
    'RUB',
    'Новая категория',
    'Магазин',
    'OK',
    id,
  ];
  test('overlapping imports and user edits retain identity, deletion is not resurrected', async () => {
    const preview = await f.imports.prepare(file([row('a'), row('b')]), detectMapping(headers), {
      Основной: source,
    });
    expect((await f.imports.commit(preview, f.command())).createdOperations).toBe(2);
    const operations = await f.finance.operations({ period });
    const first = operations.rows[0]!;
    await f.finance.saveOperation(
      {
        ...input,
        id: first.id,
        expectedRevision: first.revision,
        categoryId: first.categoryId,
        amountMinor: '777',
      },
      f.command(),
    );
    const changed = await f.finance.operation(first.id);
    await f.finance.deleteOperation(changed.id, changed.revision, f.command());
    const next = await f.imports.prepare(
      file([row('a'), row('b'), row('c', '-200')]),
      detectMapping(headers),
      { Основной: source },
    );
    expect(next.rows.filter((item) => item.state === 'duplicate')).toHaveLength(2);
    expect((await f.imports.commit(next, f.command())).createdOperations).toBe(1);
    expect((await f.finance.statistics(period, 'expense')).expense).toBe('30000');
  });
  test('identical real purchases without bank ID keep multiplicity', async () => {
    const preview = await f.imports.prepare(file([row(''), row('')]), detectMapping(headers), {
      Основной: source,
    });
    for (const item of preview.rows) item.selected = true;
    expect((await f.imports.commit(preview, f.command())).createdOperations).toBe(2);
    const again = await f.imports.prepare(file([row(''), row('')]), detectMapping(headers), {
      Основной: source,
    });
    expect(again.rows.every((item) => item.state === 'duplicate')).toBe(true);
  });
  test('an invalid selected category rolls back the entire import', async () => {
    const preview = await f.imports.prepare(file([row('a'), row('b')]), detectMapping(headers), {
      Основной: source,
    });
    preview.rows[1]!.categoryId = 'missing';
    await expect(f.imports.commit(preview, f.command())).rejects.toThrow();
    expect((await f.finance.operations({ period })).rows).toHaveLength(0);
    expect((await f.finance.categories()).some((item) => item.name === 'Новая категория')).toBe(
      false,
    );
  });
});
