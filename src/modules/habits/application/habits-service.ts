import type { Store } from '@/core/application/commands';
import { runCommand } from '@/core/application/commands';
import type { CommandContext, Environment } from '@/core/application/ports';
import { assertDate, weekday } from '@/core/domain/calendar';
import { AppError, requireValue } from '@/core/domain/errors';
import { isPlanned, reminderSlots, yearStatistics } from '../domain/habits';
import type { HabitInput, HabitsClient } from './contracts';
import type { HabitsRepository } from './ports';

export class HabitsService implements HabitsClient {
  constructor(
    private readonly store: Store<HabitsRepository>,
    private readonly env: Environment,
  ) {}
  list() {
    return this.store.read((repo) => repo.list());
  }
  async get(id: string) {
    return this.store.read(async (repo) => {
      const habit = await repo.get(id);
      if (!habit) throw new AppError('NOT_FOUND', 'Привычка не найдена');
      return habit;
    });
  }
  save(input: HabitInput, context: CommandContext) {
    const name = input.name.trim();
    requireValue(name.length > 0 && name.length <= 60, 'Название — от 1 до 60 символов', 'name');
    requireValue(
      Number.isInteger(input.weekdaysMask) && input.weekdaysMask > 0 && input.weekdaysMask <= 127,
      'Выберите хотя бы один день',
    );
    reminderSlots(input.reminder);
    return runCommand(this.store, this.env, 'SaveHabit', input, context, async (repo) => {
      const now = this.env.now();
      const previous = input.id ? await repo.get(input.id) : null;
      if (input.id && !previous) throw new AppError('NOT_FOUND', 'Привычка не найдена');
      if (previous && previous.revision !== input.expectedRevision)
        throw new AppError('CONFLICT', 'Привычка изменилась. Откройте её заново');
      const preserveToday = Boolean(
        previous?.completions.includes(now.today) &&
        !(input.weekdaysMask & (1 << weekday(now.today))),
      );
      const id = input.id ?? this.env.id();
      await repo.put(id, { ...input, name }, now.today, now.iso, preserveToday);
      return id;
    });
  }
  remove(id: string, revision: number, context: CommandContext) {
    return runCommand(
      this.store,
      this.env,
      'DeleteHabit',
      { id, revision },
      context,
      async (repo) => {
        const habit = await repo.get(id);
        if (!habit) throw new AppError('NOT_FOUND', 'Привычка не найдена');
        if (habit.revision !== revision) throw new AppError('CONFLICT', 'Привычка изменилась');
        await repo.remove(id, habit.reminderRevision + 1);
      },
    );
  }
  setCompletion(id: string, date: string, completed: boolean, context: CommandContext) {
    assertDate(date);
    return runCommand(
      this.store,
      this.env,
      'SetCompletion',
      { id, date, completed },
      context,
      async (repo) => {
        const now = this.env.now();
        const habit = await repo.get(id);
        if (!habit) throw new AppError('NOT_FOUND', 'Привычка не найдена');
        requireValue(date <= now.today, 'Будущее нельзя отметить');
        requireValue(isPlanned(habit, date), 'На этот день привычка не запланирована');
        await repo.setCompletion(id, date, completed, now.iso);
      },
    );
  }
  async statistics(year: number, habitId?: string) {
    const today = this.env.now().today;
    requireValue(
      Number.isInteger(year) && year >= 1900 && year <= Number(today.slice(0, 4)),
      'Недоступный год',
    );
    const habits = habitId ? [await this.get(habitId)] : await this.list();
    return yearStatistics(habits, year, today);
  }
}
