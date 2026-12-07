import { SqlCommandRepository } from '@/infrastructure/database/command-repository';
import type { SqlValue } from '@/core/application/ports';
import type { Period } from '@/core/domain/calendar';
import type {
  Category,
  CategoryInput,
  CategoryTotal,
  Operation,
  OperationFilter,
  OperationInput,
  OperationType,
  Statistics,
} from '../application/contracts';
import type { FinanceRepository } from '../application/ports';

const categorySelect = `SELECT c.id, c.type, c.name, c.icon_id AS iconId, c.color_id AS colorId,
  c.is_fallback AS isFallback, c.revision,
  (SELECT COUNT(*) FROM operations o WHERE o.category_id = c.id) +
  (SELECT COUNT(*) FROM bank_category_mappings m WHERE m.category_id = c.id) AS usageCount FROM categories c`;
const operationSelect = `SELECT o.id, o.type, CAST(o.amount_minor AS TEXT) AS amountMinor,
  o.category_id AS categoryId, c.name AS categoryName, c.icon_id AS iconId, c.color_id AS colorId,
  o.local_date AS localDate, o.local_time AS localTime, o.note, o.origin, o.revision,
  json_extract(e.original_json, '$.description') AS bankDescription
  FROM operations o JOIN categories c ON c.id = o.category_id
  LEFT JOIN imported_events e ON e.operation_id = o.id`;

export class SqlFinanceRepository extends SqlCommandRepository implements FinanceRepository {
  async categories(type?: OperationType) {
    const rows = await this.sql.all<Category>(
      `${categorySelect} ${type ? 'WHERE c.type = ?' : ''} ORDER BY c.is_fallback, c.name COLLATE NOCASE`,
      type ? [type] : [],
    );
    return rows.map((category) => ({ ...category, isFallback: Boolean(category.isFallback) }));
  }
  async category(id: string) {
    const category = await this.sql.first<Category>(`${categorySelect} WHERE c.id = ?`, [id]);
    return category ? { ...category, isFallback: Boolean(category.isFallback) } : null;
  }
  async categoryNameExists(type: OperationType, key: string, exceptId: string) {
    return Boolean(
      await this.sql.first(
        'SELECT id FROM categories WHERE type = ? AND name_key = ? AND id != ?',
        [type, key, exceptId],
      ),
    );
  }
  async putCategory(id: string, input: CategoryInput, key: string, now: string) {
    await this.sql.run(
      `INSERT INTO categories(id,type,name,name_key,icon_id,color_id,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET type=excluded.type,name=excluded.name,
      name_key=excluded.name_key,icon_id=excluded.icon_id,color_id=excluded.color_id,revision=categories.revision+1,updated_at=excluded.updated_at`,
      [id, input.type, input.name, key, input.iconId, input.colorId, now, now],
    );
  }
  async deleteCategory(id: string, replacementId: string | null, now: string) {
    if (replacementId) {
      await this.sql.run(
        'UPDATE operations SET category_id = ?, revision = revision + 1, updated_at = ? WHERE category_id = ?',
        [replacementId, now, id],
      );
      await this.sql.run(
        'UPDATE bank_category_mappings SET category_id = ? WHERE category_id = ?',
        [replacementId, id],
      );
    }
    await this.sql.run('DELETE FROM categories WHERE id = ?', [id]);
  }
  operation(id: string, includeDeleted = false) {
    return this.sql.first<Operation>(
      `${operationSelect} WHERE o.id = ? ${includeDeleted ? '' : 'AND o.deleted_at IS NULL'}`,
      [id],
    );
  }
  async operations(filter: OperationFilter) {
    const where = ['o.deleted_at IS NULL', 'o.local_date BETWEEN ? AND ?'];
    const params: SqlValue[] = [filter.period.from, filter.period.to];
    if (filter.type) {
      where.push('o.type = ?');
      params.push(filter.type);
    }
    if (filter.categoryIds?.length) {
      where.push(`o.category_id IN (${filter.categoryIds.map(() => '?').join(',')})`);
      params.push(...filter.categoryIds);
    }
    if (filter.cursor) {
      where.push("(o.local_date, COALESCE(o.local_time,''), o.id) < (?, ?, ?)");
      params.push(filter.cursor.localDate, filter.cursor.localTime, filter.cursor.id);
    }
    const limit = Math.min(Math.max(filter.limit ?? 50, 1), 100);
    const rows = await this.sql.all<Operation>(
      `${operationSelect} WHERE ${where.join(' AND ')} ORDER BY o.local_date DESC, COALESCE(o.local_time,'') DESC, o.id DESC LIMIT ?`,
      [...params, limit + 1],
    );
    const more = rows.length > limit;
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      rows: page,
      nextCursor:
        more && last
          ? { localDate: last.localDate, localTime: last.localTime ?? '', id: last.id }
          : undefined,
    };
  }
  async putOperation(id: string, input: OperationInput, now: { iso: string; timezone: string }) {
    await this.sql.run(
      `INSERT INTO operations(id,type,amount_minor,category_id,local_date,local_time,date_precision,timezone,note,origin,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,'manual',?,?) ON CONFLICT(id) DO UPDATE SET type=excluded.type,amount_minor=excluded.amount_minor,
      category_id=excluded.category_id,local_date=excluded.local_date,local_time=excluded.local_time,date_precision=excluded.date_precision,
      note=excluded.note,revision=operations.revision+1,updated_at=excluded.updated_at`,
      [
        id,
        input.type,
        Number(input.amountMinor),
        input.categoryId,
        input.localDate,
        input.localTime,
        input.localTime ? 'second' : 'day',
        now.timezone,
        input.note?.trim() || null,
        now.iso,
        now.iso,
      ],
    );
  }
  async setDeleted(id: string, deleted: boolean, now: string) {
    await this.sql.run(
      'UPDATE operations SET deleted_at = ?, revision = revision + 1, updated_at = ? WHERE id = ?',
      [deleted ? now : null, now, id],
    );
    await this.sql.run('UPDATE imported_events SET state = ? WHERE operation_id = ?', [
      deleted ? 'excluded' : 'linked',
      id,
    ]);
  }
  async firstOperationDate() {
    return (
      (
        await this.sql.first<{ date: string | null }>(
          'SELECT MIN(local_date) AS date FROM operations WHERE deleted_at IS NULL',
        )
      )?.date ?? null
    );
  }
  async isDeleted(id: string) {
    return Boolean(
      await this.sql.first('SELECT id FROM operations WHERE id=? AND deleted_at IS NOT NULL', [id]),
    );
  }
  async purgeOperation(id: string) {
    await this.sql.run('DELETE FROM operations WHERE id=? AND deleted_at IS NOT NULL', [id]);
  }
  async statistics(period: Period, type: OperationType): Promise<Statistics> {
    const params = [period.from, period.to];
    const totals = await this.sumGroups('type', params);
    const income = totals.find((row) => row.key === 'income')?.amountMinor ?? '0';
    const expense = totals.find((row) => row.key === 'expense')?.amountMinor ?? '0';
    const groups = await this.sumGroups('category_id', params, type);
    const categories = await this.categories(type);
    const categoryMap = new Map(categories.map((category) => [category.id, category]));
    const categoryTotals: CategoryTotal[] = groups
      .map((row) => {
        const category = categoryMap.get(row.key)!;
        return {
          categoryId: category.id,
          name: category.name,
          iconId: category.iconId,
          colorId: category.colorId,
          amountMinor: row.amountMinor,
        };
      })
      .sort((a, b) => (BigInt(a.amountMinor) > BigInt(b.amountMinor) ? -1 : 1));
    const days = await this.sumGroups('local_date', params, type);
    const count = await this.sql.first<{ count: number }>(
      'SELECT COUNT(*) AS count FROM operations WHERE deleted_at IS NULL AND local_date BETWEEN ? AND ? AND type = ?',
      [...params, type],
    );
    return {
      income,
      expense,
      difference: (BigInt(income) - BigInt(expense)).toString(),
      count: count?.count ?? 0,
      categories: categoryTotals,
      days: days.map((row) => ({ localDate: row.key, amountMinor: row.amountMinor })),
    };
  }
  private async sumGroups(
    column: 'type' | 'category_id' | 'local_date',
    period: string[],
    type?: OperationType,
  ) {
    const where = `deleted_at IS NULL AND local_date BETWEEN ? AND ?${type ? ' AND type = ?' : ''}`;
    const params = type ? [...period, type] : period;
    try {
      return await this.sql.all<{ key: string; amountMinor: string }>(
        `SELECT ${column} AS key, CAST(SUM(amount_minor) AS TEXT) AS amountMinor FROM operations WHERE ${where} GROUP BY ${column}`,
        params,
      );
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('integer overflow')) throw error;
      const totals = new Map<string, bigint>();
      let cursor = '';
      for (;;) {
        const rows = await this.sql.all<{ id: string; key: string; amount: number }>(
          `SELECT id,${column} AS key,amount_minor AS amount FROM operations WHERE ${where} AND id > ? ORDER BY id LIMIT 500`,
          [...params, cursor],
        );
        for (const row of rows)
          totals.set(row.key, (totals.get(row.key) ?? 0n) + BigInt(row.amount));
        if (rows.length < 500) break;
        cursor = rows.at(-1)!.id;
      }
      return [...totals].map(([key, amount]) => ({ key, amountMinor: amount.toString() }));
    }
  }
}
