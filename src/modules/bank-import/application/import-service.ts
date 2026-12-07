import type { Store } from '@/core/application/commands';
import { runCommand } from '@/core/application/commands';
import type { CommandContext, Environment } from '@/core/application/ports';
import { AppError, errorMessage, requireValue } from '@/core/domain/errors';
import { normalizeName } from '@/core/domain/names';
import { normalizeBankRow, type ColumnMapping } from '../domain/bank-event';
import type {
  ImportClient,
  ImportFile,
  ImportResult,
  ImportSession,
  ImportSource,
  PreviewRow,
} from './contracts';
import type { BankRepository, ImportedIdentity, ImportWrite } from './ports';

const identityKey = (event: {
  sourceId: string;
  externalId: string | null;
  fingerprint: string | null;
}) =>
  `${event.sourceId}:${event.externalId ? `id:${event.externalId}` : `fp:${event.fingerprint}`}`;

function identityCounts(identities: ImportedIdentity[]) {
  const counts = new Map<string, number>();
  for (const identity of identities) {
    const key = identityKey(identity);
    counts.set(
      key,
      identity.externalId ? 1 : Math.max(counts.get(key) ?? 0, identity.occurrence ?? 0),
    );
  }
  return counts;
}

export class ImportService implements ImportClient {
  private readonly sessions = new Map<
    string,
    { session: ImportSession; counts: Map<string, number>; cleanup: () => void }
  >();
  constructor(
    private readonly store: Store<BankRepository>,
    private readonly env: Environment,
  ) {}

  sources() {
    return this.store.read((repo) => repo.sources());
  }
  cancel(id: string) {
    this.sessions.get(id)?.cleanup();
    this.sessions.delete(id);
  }

  updateDecision(
    id: string,
    index: number,
    changes: Partial<Pick<PreviewRow, 'selected' | 'categoryId' | 'type' | 'linkId'>>,
  ): ImportSession {
    const prepared = this.sessions.get(id);
    requireValue(prepared, 'Предпросмотр устарел');
    const old = prepared.session.rows[index];
    requireValue(
      old &&
        (!changes.selected || (old.event && old.state !== 'invalid' && old.state !== 'duplicate')),
      'Эту строку нельзя добавить',
    );
    const session = {
      ...prepared.session,
      version: prepared.session.version + 1,
      rows: prepared.session.rows.map((row) =>
        row.index === index ? { ...row, ...changes } : row,
      ),
    };
    prepared.session = session;
    return session;
  }

  clearSelection(id: string): ImportSession {
    const prepared = this.sessions.get(id);
    requireValue(prepared, 'Предпросмотр устарел');
    const session = {
      ...prepared.session,
      version: prepared.session.version + 1,
      rows: prepared.session.rows.map((row) => (row.selected ? { ...row, selected: false } : row)),
    };
    prepared.session = session;
    return session;
  }

  async prepare(
    file: ImportFile,
    mapping: ColumnMapping,
    sources: Record<string, ImportSource>,
    onProgress?: (count: number) => void,
    signal?: AbortSignal,
  ): Promise<ImportSession> {
    requireValue(file.table.rows.length <= 50_000, 'В файле больше 50 000 операций');
    const formulaRows = new Set(file.table.formulaRows ?? []);
    const today = this.env.now().today;
    const rows: PreviewRow[] = [];
    for (let index = 0; index < file.table.rows.length; index++) {
      if (signal?.aborted) throw new AppError('CANCELLED', 'Импорт отменён');
      const row = file.table.rows[index]!;
      try {
        requireValue(
          !formulaRows.has(index),
          'Строка содержит формулу. Используйте выгрузку со значениями',
        );
        const group =
          mapping.account >= 0 ? row[mapping.account]?.trim() || 'Основной' : 'Основной';
        const source = sources[group];
        requireValue(source, `Не выбран источник для счёта «${group}»`);
        const event = normalizeBankRow(row, mapping, source.id, index, today);
        rows.push({
          index,
          event,
          error: null,
          state: event.needsReview ? 'review' : 'new',
          selected: !event.needsReview,
          categoryId: null,
          type: event.type,
          linkId: null,
          candidates: [],
        });
      } catch (error) {
        rows.push({
          index,
          event: null,
          error: errorMessage(error),
          state: 'invalid',
          selected: false,
          categoryId: null,
          type: 'expense',
          linkId: null,
          candidates: [],
        });
      }
      if (index % 500 === 0) {
        onProgress?.(index);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    const events = rows.flatMap((row) => (row.event ? [row.event] : []));
    const [identities, candidates] = await this.store.read(async (repo) =>
      Promise.all([repo.identities(events), repo.manualCandidates(events)]),
    );
    if (signal?.aborted) throw new AppError('CANCELLED', 'Импорт отменён');
    const counts = identityCounts(identities);
    const coarse = new Map<string, Set<string>>();
    for (const identity of identities) {
      const event = identity.original;
      const key = `${identity.sourceId}:${event.localDate}:${event.type}:${event.amountMinor}`;
      const keys = coarse.get(key) ?? new Set<string>();
      keys.add(identityKey(identity));
      coarse.set(key, keys);
    }
    const originals = new Map(
      identities
        .filter((item) => item.externalId)
        .map((item) => [identityKey(item), item.original]),
    );
    const candidatesByValue = new Map<string, typeof candidates>();
    for (const candidate of candidates) {
      const key = `${candidate.localDate}:${candidate.type}:${candidate.amountMinor}`;
      const list = candidatesByValue.get(key) ?? [];
      list.push(candidate);
      candidatesByValue.set(key, list);
    }
    const seen = new Map<string, number>();
    const total = new Map<string, number>();
    for (const event of events)
      total.set(identityKey(event), (total.get(identityKey(event)) ?? 0) + 1);
    for (const row of rows) {
      const event = row.event;
      if (!event) continue;
      const key = identityKey(event);
      const occurrence = (seen.get(key) ?? 0) + 1;
      seen.set(key, occurrence);
      const original = originals.get(key);
      if (
        original &&
        (original.amountMinor !== event.amountMinor ||
          original.type !== event.type ||
          original.localDate !== event.localDate)
      ) {
        row.state = 'invalid';
        row.selected = false;
        row.error = 'Банковский ID уже учтён с другой суммой или датой';
      } else if (
        event.externalId ? counts.has(key) || occurrence > 1 : occurrence <= (counts.get(key) ?? 0)
      ) {
        row.state = 'duplicate';
        row.selected = false;
      } else {
        row.candidates = (
          candidatesByValue.get(`${event.localDate}:${event.type}:${event.amountMinor}`) ?? []
        ).slice(0, 10);
        const similar = coarse.get(
          `${event.sourceId}:${event.localDate}:${event.type}:${event.amountMinor}`,
        );
        if (
          row.candidates.length ||
          (!event.externalId && (total.get(key) ?? 0) > 1) ||
          (similar && similar.size > (similar.has(key) ? 1 : 0))
        ) {
          row.state = 'review';
          row.selected = false;
        }
      }
    }
    const id = this.env.id();
    const session: ImportSession = {
      id,
      fileName: file.name,
      sha256: file.sha256,
      rows,
      sources: [...new Map(Object.values(sources).map((source) => [source.id, source])).values()],
      version: 1,
    };
    this.sessions.set(id, { session, counts, cleanup: file.cleanup });
    onProgress?.(rows.length);
    return session;
  }

  async commit(session: ImportSession, context: CommandContext): Promise<ImportResult> {
    const prepared = this.sessions.get(session.id);
    requireValue(
      prepared && prepared.session === session,
      'Предпросмотр устарел. Выберите файл заново',
    );
    const selected = session.rows.filter(
      (row) => row.selected && row.event && row.state !== 'duplicate' && row.state !== 'invalid',
    );
    requireValue(selected.length > 0, 'Выберите операции');
    const decisionHash = selected.map((row) => [row.index, row.categoryId, row.type, row.linkId]);
    return runCommand(
      this.store,
      this.env,
      'CommitImport',
      { sessionId: session.id, decisionHash },
      context,
      async (repo) => {
        const now = this.env.now();
        const currentCounts = identityCounts(
          await repo.identities(selected.map((row) => row.event!)),
        );
        for (const row of selected) {
          const key = identityKey(row.event!);
          if ((currentCounts.get(key) ?? 0) !== (prepared.counts.get(key) ?? 0)) {
            throw new AppError(
              'IMPORT_REVIEW_REQUIRED',
              'Данные изменились. Подготовьте предпросмотр заново',
            );
          }
        }
        for (const source of session.sources) await repo.ensureSource(source, now.iso);
        const batchId = this.env.id();
        const linked = selected.filter((row) => row.linkId).length;
        await repo.createBatch(
          batchId,
          context.commandId,
          session.sha256,
          selected.length - linked,
          linked,
          now.iso,
        );
        const categories = await repo.categories();
        const names = new Map(
          categories.map((category) => [
            `${category.type}:${normalizeName(category.name)}`,
            category.id,
          ]),
        );
        const byId = new Map(categories.map((category) => [category.id, category]));
        const mappings = new Map<string, string>();
        const linkedIds = new Set<string>();
        const pending: ImportWrite[] = [];
        let createdCategories = 0;
        const usedDates: string[] = [];
        for (let index = 0; index < selected.length; index++) {
          const row = selected[index]!;
          const event = row.event!;
          let operationId = row.linkId;
          let newOperation: ImportWrite['newOperation'] = null;
          if (operationId) {
            const operation = await repo.operation(operationId);
            requireValue(
              operation && !linkedIds.has(operationId),
              'Операция для связи больше недоступна',
            );
            const isAlreadyImported = (await repo.manualCandidates([event])).find(
              (item) => item.id === operationId,
            )?.alreadyImported;
            requireValue(
              !isAlreadyImported &&
                operation.type === event.type &&
                operation.amountMinor === event.amountMinor &&
                operation.localDate === event.localDate,
              'Выберите соответствующую ручную операцию',
            );
            linkedIds.add(operationId);
          } else {
            let categoryId = row.categoryId;
            if (categoryId)
              requireValue(
                byId.get(categoryId)?.type === row.type,
                'Категория операции изменилась',
              );
            const nameKey = normalizeName(event.categoryName);
            const mappingKey = `${event.sourceId}:${row.type}:${nameKey}`;
            if (!categoryId && nameKey) {
              if (!mappings.has(mappingKey)) {
                const mapped = await repo.mapping(event.sourceId, row.type, nameKey);
                if (mapped) mappings.set(mappingKey, mapped);
              }
              categoryId = mappings.get(mappingKey) ?? names.get(`${row.type}:${nameKey}`) ?? null;
            }
            if (!categoryId && !nameKey) categoryId = `fallback-${row.type}`;
            if (!categoryId) {
              const name = event.categoryName.trim().slice(0, 40);
              const truncated = normalizeName(name);
              requireValue(
                !names.has(`${row.type}:${truncated}`),
                'Длинные названия категорий совпали. Выберите категорию вручную',
              );
              categoryId = this.env.id();
              await repo.putCategory(
                categoryId,
                { name, type: row.type, iconId: 'shapes', colorId: 'purple' },
                truncated,
                now.iso,
              );
              names.set(`${row.type}:${truncated}`, categoryId);
              createdCategories++;
            }
            if (nameKey && mappings.get(mappingKey) !== categoryId) {
              await repo.saveMapping(event.sourceId, row.type, nameKey, categoryId);
              mappings.set(mappingKey, categoryId);
            }
            operationId = this.env.id();
            newOperation = { type: row.type, categoryId };
          }
          const key = identityKey(event);
          const occurrence = (currentCounts.get(key) ?? 0) + 1;
          currentCounts.set(key, occurrence);
          pending.push({
            eventId: this.env.id(),
            event,
            operationId,
            occurrence: event.externalId ? null : occurrence,
            newOperation,
          });
          if (pending.length === 80) {
            await repo.insertRows(batchId, pending, now.iso, now.timezone);
            pending.length = 0;
          }
          usedDates.push(event.localDate);
        }
        if (pending.length) await repo.insertRows(batchId, pending, now.iso, now.timezone);
        const dates = usedDates.sort();
        return {
          createdOperations: selected.length - linked,
          linkedOperations: linked,
          createdCategories,
          skippedRows: session.rows.length - selected.length,
          period: dates.length ? { from: dates[0]!, to: dates.at(-1)! } : null,
        };
      },
    );
  }
}
