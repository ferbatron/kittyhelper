import type { CommandContext, Environment } from '@/core/application/ports';
import { runCommand, type Store } from '@/core/application/commands';
import { assertDate, validatePeriod, type Period } from '@/core/domain/calendar';
import { AppError, requireValue } from '@/core/domain/errors';
import { validMinor } from '@/core/domain/money';
import { normalizeName } from '@/core/domain/names';
import type {
  CategoryInput,
  FinanceClient,
  OperationFilter,
  OperationInput,
  OperationType,
} from './contracts';
import type { FinanceRepository } from './ports';

export class FinanceService implements FinanceClient {
  private readonly undoDeadlines = new Map<string, number>();
  private readonly cleanupTimers = new Map<string, ReturnType<typeof setTimeout>>();
  constructor(
    private readonly store: Store<FinanceRepository>,
    private readonly env: Environment,
  ) {}

  dispose() {
    for (const timer of this.cleanupTimers.values()) clearTimeout(timer);
    this.cleanupTimers.clear();
    this.undoDeadlines.clear();
  }

  categories(type?: OperationType) {
    return this.store.read((repo) => repo.categories(type));
  }
  firstOperationDate() {
    return this.store.read((repo) => repo.firstOperationDate());
  }

  async operation(id: string) {
    return this.store.read(async (repo) => {
      const operation = await repo.operation(id);
      if (!operation) throw new AppError('NOT_FOUND', 'Операция не найдена');
      return operation;
    });
  }

  operations(filter: OperationFilter) {
    validatePeriod(filter.period);
    return this.store.read((repo) => repo.operations(filter));
  }

  statistics(period: Period, type: OperationType) {
    validatePeriod(period);
    return this.store.read((repo) => repo.statistics(period, type));
  }

  saveCategory(input: CategoryInput, context: CommandContext): Promise<string> {
    requireValue(input.type === 'expense' || input.type === 'income', 'Некорректный тип категории');
    const name = input.name.trim();
    requireValue(name.length >= 1 && name.length <= 40, 'Название — от 1 до 40 символов', 'name');
    return runCommand(this.store, this.env, 'SaveCategory', input, context, async (repo) => {
      const existing = input.id ? await repo.category(input.id) : null;
      if (input.id && !existing) throw new AppError('NOT_FOUND', 'Категория не найдена');
      if (existing && existing.revision !== input.expectedRevision)
        throw new AppError('CONFLICT', 'Категория изменилась. Откройте её заново');
      requireValue(
        !existing ||
          existing.type === input.type ||
          (!existing.isFallback && existing.usageCount === 0),
        'Тип используемой категории менять нельзя',
      );
      const id = input.id ?? this.env.id();
      const key = normalizeName(name);
      requireValue(
        !(await repo.categoryNameExists(input.type, key, id)),
        'Такая категория уже существует',
        'name',
      );
      await repo.putCategory(id, { ...input, name }, key, this.env.now().iso);
      return id;
    });
  }

  deleteCategory(
    id: string,
    replacementId: string | null,
    revision: number,
    context: CommandContext,
  ) {
    return runCommand(
      this.store,
      this.env,
      'DeleteCategory',
      { id, replacementId, revision },
      context,
      async (repo) => {
        const category = await repo.category(id);
        if (!category) throw new AppError('NOT_FOUND', 'Категория не найдена');
        requireValue(!category.isFallback, 'Системную категорию удалить нельзя');
        if (category.revision !== revision) throw new AppError('CONFLICT', 'Категория изменилась');
        if (category.usageCount > 0) {
          const replacement = replacementId ? await repo.category(replacementId) : null;
          requireValue(
            replacement && replacement.id !== id && replacement.type === category.type,
            'Выберите категорию для переноса операций',
          );
        }
        await repo.deleteCategory(id, replacementId, this.env.now().iso);
      },
    );
  }

  saveOperation(input: OperationInput, context: CommandContext): Promise<string> {
    requireValue(input.type === 'expense' || input.type === 'income', 'Некорректный тип операции');
    validMinor(input.amountMinor);
    assertDate(input.localDate);
    const now = this.env.now();
    requireValue(input.localDate <= now.today, 'Будущую операцию пока нельзя добавить', 'date');
    requireValue(
      input.localTime === null || /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(input.localTime),
      'Проверьте время',
      'time',
    );
    requireValue(
      input.localDate !== now.today || input.localTime === null || input.localTime <= now.time,
      'Будущую операцию пока нельзя добавить',
      'time',
    );
    requireValue(!input.note || input.note.length <= 250, 'Заметка — до 250 символов', 'note');
    return runCommand(this.store, this.env, 'SaveOperation', input, context, async (repo) => {
      const category = await repo.category(input.categoryId);
      requireValue(
        category?.type === input.type,
        'Выберите категорию соответствующего типа',
        'categoryId',
      );
      if (input.id) {
        const existing = await repo.operation(input.id);
        if (!existing) throw new AppError('NOT_FOUND', 'Операция не найдена');
        if (existing.revision !== input.expectedRevision)
          throw new AppError('CONFLICT', 'Операция изменилась. Откройте её заново');
      }
      const id = input.id ?? this.env.id();
      await repo.putOperation(id, input, now);
      return id;
    });
  }

  async deleteOperation(id: string, revision: number, context: CommandContext) {
    await runCommand(
      this.store,
      this.env,
      'DeleteOperation',
      { id, revision },
      context,
      async (repo) => {
        const operation = await repo.operation(id);
        if (!operation) throw new AppError('NOT_FOUND', 'Операция не найдена');
        if (operation.revision !== revision) throw new AppError('CONFLICT', 'Операция изменилась');
        await repo.setDeleted(id, true, this.env.now().iso);
      },
    );
    clearTimeout(this.cleanupTimers.get(id));
    this.undoDeadlines.set(id, this.env.monotonic() + 4000);
    this.cleanupTimers.set(
      id,
      setTimeout(() => {
        this.undoDeadlines.delete(id);
        this.cleanupTimers.delete(id);
        void this.store.write((repo) => repo.purgeOperation(id)).catch(() => undefined);
      }, 4000),
    );
  }

  async restoreOperation(id: string, context: CommandContext) {
    await runCommand(this.store, this.env, 'RestoreOperation', { id }, context, async (repo) => {
      requireValue(
        (this.undoDeadlines.get(id) ?? -1) >= this.env.monotonic() && (await repo.isDeleted(id)),
        'Время отмены истекло',
      );
      await repo.setDeleted(id, false, this.env.now().iso);
    });
    clearTimeout(this.cleanupTimers.get(id));
    this.cleanupTimers.delete(id);
    this.undoDeadlines.delete(id);
  }
}
