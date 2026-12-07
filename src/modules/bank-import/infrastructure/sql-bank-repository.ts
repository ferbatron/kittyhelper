import { SqlFinanceRepository } from '@/modules/finance/infrastructure/sql-finance-repository';
import type { BankRepository, ImportedIdentity, ImportWrite } from '../application/ports';
import type { BankEvent } from '../domain/bank-event';
import type { ImportSource } from '../application/contracts';
import { AppError } from '@/core/domain/errors';

export class SqlBankRepository extends SqlFinanceRepository implements BankRepository {
  async insertRows(batchId: string, rows: ImportWrite[], now: string, timezone: string) {
    const created = rows.filter((row) => row.newOperation);
    if (created.length)
      await this.sql.run(
        `INSERT INTO operations(id,type,amount_minor,category_id,local_date,local_time,date_precision,timezone,note,origin,created_at,updated_at) VALUES ${created.map(() => "(?,?,?,?,?,?,?,?,NULL,'tbank',?,?)").join(',')}`,
        created.flatMap((row) => [
          row.operationId,
          row.newOperation!.type,
          Number(row.event.amountMinor),
          row.newOperation!.categoryId,
          row.event.localDate,
          row.event.localTime,
          row.event.localTime ? 'second' : 'day',
          timezone,
          now,
          now,
        ]),
      );
    const linked = rows.filter((row) => !row.newOperation).map((row) => row.operationId);
    if (linked.length)
      await this.sql.run(
        `UPDATE operations SET origin='tbank' WHERE id IN (${linked.map(() => '?').join(',')})`,
        linked,
      );
    await this.sql.run(
      `INSERT INTO imported_events VALUES ${rows.map(() => "(?,?,?,?,?,?,?,?,'linked',1,'tbank-tabular-1',?,?)").join(',')}`,
      rows.flatMap((row) => [
        row.eventId,
        row.event.sourceId,
        batchId,
        row.event.externalId ? 'external_id' : 'fingerprint',
        row.event.externalId,
        row.event.fingerprint,
        row.occurrence,
        row.operationId,
        JSON.stringify(row.event),
        now,
      ]),
    );
  }
  sources() {
    return this.sql.all<ImportSource>(
      'SELECT id,display_name AS name,external_account_id AS externalAccountId FROM import_sources ORDER BY created_at',
    );
  }
  async ensureSource(source: ImportSource, now: string) {
    if (source.externalAccountId) {
      const current = await this.sql.first<{ id: string; account: string | null }>(
        'SELECT id,external_account_id AS account FROM import_sources WHERE id=? OR external_account_id=?',
        [source.id, source.externalAccountId],
      );
      if (
        current &&
        (current.id !== source.id ||
          (current.account && current.account !== source.externalAccountId))
      )
        throw new AppError(
          'CONFLICT',
          'Счёт уже связан с другим источником. Проверьте источник импорта',
        );
    }
    await this.sql.run(
      "INSERT INTO import_sources VALUES(?,'tbank',?,?,?) ON CONFLICT(id) DO UPDATE SET external_account_id=COALESCE(import_sources.external_account_id,excluded.external_account_id)",
      [source.id, source.name, source.externalAccountId ?? null, now],
    );
  }
  async identities(events: BankEvent[]): Promise<ImportedIdentity[]> {
    type Row = {
      sourceId: string;
      externalId: string | null;
      fingerprint: string | null;
      occurrence: number | null;
      original: string;
    };
    const unique = new Map<string, ImportedIdentity>();
    const add = (rows: Row[]) => {
      for (const row of rows)
        unique.set(
          `${row.sourceId}:${row.externalId ? 'id:' + row.externalId : 'fp:' + row.fingerprint}`,
          { ...row, original: JSON.parse(row.original) as BankEvent },
        );
    };
    const sources = new Map<string, BankEvent[]>();
    for (const event of events) {
      const list = sources.get(event.sourceId) ?? [];
      list.push(event);
      sources.set(event.sourceId, list);
    }
    for (const [sourceId, sourceEvents] of sources) {
      const relevant = [
        ...new Map(
          sourceEvents.map((event) => [
            event.externalId ? 'id:' + event.externalId : 'fp:' + event.fingerprint,
            event,
          ]),
        ).values(),
      ];
      for (let offset = 0; offset < relevant.length; offset += 400) {
        const chunk = relevant.slice(offset, offset + 400);
        const ids = chunk.flatMap((event) => (event.externalId ? [event.externalId] : []));
        const hashes = [...new Set(chunk.map((event) => event.fingerprint))];
        const conditions = [];
        if (ids.length) conditions.push(`external_id IN (${ids.map(() => '?').join(',')})`);
        if (hashes.length) conditions.push(`fingerprint IN (${hashes.map(() => '?').join(',')})`);
        add(
          await this.sql.all<Row>(
            `SELECT source_id AS sourceId,external_id AS externalId,fingerprint,MAX(occurrence) AS occurrence,original_json AS original FROM imported_events WHERE source_id=? AND (${conditions.join(' OR ')}) GROUP BY source_id,key_kind,external_id,fingerprint`,
            [sourceId, ...ids, ...hashes],
          ),
        );
      }
      const coarse = [
        ...new Map(
          sourceEvents.map((event) => [
            `${event.localDate}:${event.type}:${event.amountMinor}`,
            [event.localDate, event.type, event.amountMinor],
          ]),
        ).values(),
      ];
      for (let offset = 0; offset < coarse.length; offset += 400) {
        add(
          await this.sql.all<Row>(
            `SELECT e.source_id AS sourceId,e.external_id AS externalId,e.fingerprint,MAX(e.occurrence) AS occurrence,e.original_json AS original
          FROM json_each(?) j JOIN imported_events e ON e.source_id=?
          AND json_extract(e.original_json,'$.localDate')=json_extract(j.value,'$[0]')
          AND json_extract(e.original_json,'$.type')=json_extract(j.value,'$[1]')
          AND json_extract(e.original_json,'$.amountMinor')=json_extract(j.value,'$[2]')
          GROUP BY e.source_id,e.key_kind,e.external_id,e.fingerprint`,
            [JSON.stringify(coarse.slice(offset, offset + 400)), sourceId],
          ),
        );
      }
    }
    return [...unique.values()];
  }
  async manualCandidates(events: BankEvent[]) {
    type Candidate = {
      id: string;
      localDate: string;
      type: string;
      amountMinor: string;
      categoryName: string;
      alreadyImported: boolean;
    };
    const results = new Map<string, Candidate>();
    const keys = [
      ...new Map(
        events.map((event) => [
          `${event.localDate}:${event.type}:${event.amountMinor}`,
          [event.localDate, event.type, Number(event.amountMinor)],
        ]),
      ).values(),
    ];
    for (let offset = 0; offset < keys.length; offset += 400) {
      const rows = await this.sql.all<Candidate>(
        `SELECT DISTINCT o.id,o.local_date AS localDate,o.type,CAST(o.amount_minor AS TEXT) AS amountMinor,c.name AS categoryName,
        EXISTS(SELECT 1 FROM imported_events e WHERE e.operation_id=o.id) AS alreadyImported
        FROM json_each(?) j JOIN operations o ON o.id IN (
          SELECT id FROM operations candidate WHERE candidate.local_date=json_extract(j.value,'$[0]') AND candidate.type=json_extract(j.value,'$[1]')
          AND candidate.amount_minor=json_extract(j.value,'$[2]') AND candidate.deleted_at IS NULL ORDER BY candidate.id LIMIT 10)
        JOIN categories c ON c.id=o.category_id`,
        [JSON.stringify(keys.slice(offset, offset + 400))],
      );
      for (const row of rows) results.set(row.id, row);
    }
    return [...results.values()];
  }
  async mapping(sourceId: string, type: string, nameKey: string) {
    return (
      (
        await this.sql.first<{ id: string }>(
          'SELECT category_id AS id FROM bank_category_mappings WHERE source_id=? AND type=? AND bank_name_key=?',
          [sourceId, type, nameKey],
        )
      )?.id ?? null
    );
  }
  async saveMapping(sourceId: string, type: string, nameKey: string, categoryId: string) {
    await this.sql.run('INSERT OR REPLACE INTO bank_category_mappings VALUES(?,?,?,?)', [
      sourceId,
      type,
      nameKey,
      categoryId,
    ]);
  }
  async createBatch(
    id: string,
    commandId: string,
    hash: string,
    created: number,
    linked: number,
    now: string,
  ) {
    await this.sql.run('INSERT INTO import_batches VALUES(?,?,?,?,?,?)', [
      id,
      commandId,
      hash,
      created,
      linked,
      now,
    ]);
  }
}
