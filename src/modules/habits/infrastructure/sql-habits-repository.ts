import { SqlCommandRepository } from '@/infrastructure/database/command-repository';
import type { Habit, HabitInput } from '../application/contracts';
import type { HabitsRepository } from '../application/ports';
import type { ReminderConfig } from '../domain/habits';

interface HabitRow {
  id: string;
  name: string;
  iconId: string;
  colorId: string;
  startDate: string;
  reminderJson: string;
  reminderRevision: number;
  revision: number;
}

export class SqlHabitsRepository extends SqlCommandRepository implements HabitsRepository {
  async list(): Promise<Habit[]> {
    const rows = await this.sql
      .all<HabitRow>(`SELECT id,name,icon_id AS iconId,color_id AS colorId,start_date AS startDate,
      reminder_json AS reminderJson,reminder_revision AS reminderRevision,revision FROM habits ORDER BY created_at,id`);
    const schedules = await this.sql.all<{
      habitId: string;
      effectiveFrom: string;
      weekdaysMask: number;
    }>(
      'SELECT habit_id AS habitId,effective_from AS effectiveFrom,weekdays_mask AS weekdaysMask FROM habit_schedule_versions ORDER BY effective_from',
    );
    const completions = await this.sql.all<{ habitId: string; localDate: string }>(
      'SELECT habit_id AS habitId,local_date AS localDate FROM habit_completions',
    );
    const overrides = await this.sql.all<{ habitId: string; localDate: string }>(
      'SELECT habit_id AS habitId,local_date AS localDate FROM habit_day_overrides',
    );
    const states = await this.sql.all<{ id: string; status: Habit['reminderStatus'] }>(
      "SELECT key AS id, json_extract(value_json,'$.status') AS status FROM settings WHERE key LIKE 'reminder:%'",
    );
    const stateMap = new Map(states.map((row) => [row.id.slice(9), row.status]));
    const groupDates = (items: { habitId: string; localDate: string }[]) => {
      const grouped = new Map<string, string[]>();
      for (const item of items) {
        const list = grouped.get(item.habitId) ?? [];
        list.push(item.localDate);
        grouped.set(item.habitId, list);
      }
      return grouped;
    };
    const completedMap = groupDates(completions);
    const overrideMap = groupDates(overrides);
    const scheduleMap = new Map<string, Habit['schedules']>();
    for (const item of schedules) {
      const list = scheduleMap.get(item.habitId) ?? [];
      list.push({ effectiveFrom: item.effectiveFrom, weekdaysMask: item.weekdaysMask });
      scheduleMap.set(item.habitId, list);
    }
    return rows.map((row) => {
      const reminder = JSON.parse(row.reminderJson) as ReminderConfig;
      return {
        ...row,
        reminder,
        schedules: scheduleMap.get(row.id) ?? [],
        completions: completedMap.get(row.id) ?? [],
        overrides: overrideMap.get(row.id) ?? [],
        reminderStatus: reminder.enabled ? (stateMap.get(row.id) ?? 'pending') : 'off',
      };
    });
  }
  async get(id: string) {
    return (await this.list()).find((habit) => habit.id === id) ?? null;
  }
  async put(id: string, input: HabitInput, today: string, now: string, preserveToday: boolean) {
    await this.sql.run(
      `INSERT INTO habits(id,name,icon_id,color_id,start_date,reminder_json,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,icon_id=excluded.icon_id,color_id=excluded.color_id,
      reminder_json=excluded.reminder_json,revision=habits.revision+1,reminder_revision=habits.reminder_revision+1,updated_at=excluded.updated_at`,
      [
        id,
        input.name,
        input.iconId,
        input.colorId,
        today,
        JSON.stringify(input.reminder),
        now,
        now,
      ],
    );
    const current = await this.sql.first<{ revision: number }>(
      'SELECT reminder_revision AS revision FROM habits WHERE id=?',
      [id],
    );
    await this.sql.run(
      `INSERT INTO habit_schedule_versions VALUES(?,?,?) ON CONFLICT(habit_id,effective_from) DO UPDATE SET weekdays_mask=excluded.weekdays_mask`,
      [id, today, input.weekdaysMask],
    );
    if (preserveToday)
      await this.sql.run('INSERT OR IGNORE INTO habit_day_overrides VALUES(?,?,1)', [id, today]);
    await this.sql.run(
      "INSERT OR IGNORE INTO system_effects VALUES(?,?,'reconcile_reminders',?,?,'pending',0,NULL)",
      [`remind:${id}:${current!.revision}`, id, current!.revision, '{}'],
    );
    await this.sql.run('INSERT OR REPLACE INTO settings VALUES(?,?)', [
      `reminder:${id}`,
      JSON.stringify({ status: input.reminder.enabled ? 'pending' : 'off' }),
    ]);
  }
  async remove(id: string, revision: number) {
    await this.sql.run(
      "INSERT OR IGNORE INTO system_effects VALUES(?,?,'cancel_reminders',?,?,'pending',0,NULL)",
      [`cancel:${id}:${revision}`, id, revision, '{}'],
    );
    await this.sql.run('DELETE FROM habits WHERE id=?', [id]);
    await this.sql.run('DELETE FROM settings WHERE key=?', [`reminder:${id}`]);
  }
  async setCompletion(id: string, date: string, completed: boolean, now: string) {
    if (completed)
      await this.sql.run('INSERT OR IGNORE INTO habit_completions VALUES(?,?,?)', [id, date, now]);
    else
      await this.sql.run('DELETE FROM habit_completions WHERE habit_id=? AND local_date=?', [
        id,
        date,
      ]);
  }
}
