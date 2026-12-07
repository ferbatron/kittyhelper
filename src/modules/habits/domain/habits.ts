import { addDays, datesInPeriod, weekday } from '@/core/domain/calendar';
import { requireValue } from '@/core/domain/errors';
import { z } from 'zod';

export type ReminderConfig =
  | { enabled: false }
  | { enabled: true; mode: 'times'; times: string[] }
  | { enabled: true; mode: 'interval'; from: string; to: string; hours: number };
export const reminderConfigSchema = z.union([
  z.object({ enabled: z.literal(false) }),
  z.object({
    enabled: z.literal(true),
    mode: z.literal('times'),
    times: z.array(z.string()).min(1).max(3),
  }),
  z.object({
    enabled: z.literal(true),
    mode: z.literal('interval'),
    from: z.string(),
    to: z.string(),
    hours: z.number().int().min(1).max(12),
  }),
]);
export interface HabitPlan {
  startDate: string;
  schedules: { effectiveFrom: string; weekdaysMask: number }[];
  overrides: string[];
  completions: string[];
}

export function isPlanned(habit: HabitPlan, date: string): boolean {
  if (date < habit.startDate) return false;
  if (habit.overrides.includes(date)) return true;
  const schedule = habit.schedules.findLast((item) => item.effectiveFrom <= date);
  return Boolean(schedule && schedule.weekdaysMask & (1 << weekday(date)));
}

export function reminderSlots(config: ReminderConfig): string[] {
  requireValue(reminderConfigSchema.safeParse(config).success, 'Проверьте настройку напоминаний');
  if (!config.enabled) return [];
  const valid = (time: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  if (config.mode === 'times') {
    requireValue(
      config.times.length >= 1 && config.times.length <= 3 && config.times.every(valid),
      'Выберите от 1 до 3 времён',
    );
    requireValue(
      new Set(config.times).size === config.times.length,
      'Время напоминаний не должно повторяться',
    );
    return [...config.times].sort();
  }
  requireValue(
    valid(config.from) && valid(config.to) && config.from <= config.to,
    'Проверьте окно напоминаний',
  );
  requireValue(
    Number.isInteger(config.hours) && config.hours >= 1 && config.hours <= 12,
    'Интервал — от 1 до 12 часов',
  );
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const slots: string[] = [];
  for (let value = minutes(config.from); value <= minutes(config.to); value += config.hours * 60) {
    slots.push(
      `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`,
    );
  }
  return slots;
}

export function yearStatistics(habits: HabitPlan[], year: number, today: string) {
  const period = { from: `${year}-01-01`, to: `${year}-12-31` };
  const days = datesInPeriod(period).map((date) => ({ date, planned: 0, completed: 0 }));
  for (const habit of habits) {
    const completions = new Set(habit.completions);
    for (const day of days) {
      if (!isPlanned(habit, day.date)) continue;
      day.planned += 1;
      if (day.date <= today && completions.has(day.date)) day.completed += 1;
    }
  }
  const planned = days.reduce((sum, day) => sum + day.planned, 0);
  const due = days.reduce((sum, day) => sum + (day.date <= today ? day.planned : 0), 0);
  const completed = days.reduce((sum, day) => sum + day.completed, 0);
  return {
    days,
    planned,
    due,
    completed,
    percentage: due ? Math.round((completed / due) * 100) : null,
  };
}

export function nextPlannedDate(habit: HabitPlan, today: string): string {
  for (let i = 0; i < 8; i++) {
    const day = addDays(today, i);
    if (isPlanned(habit, day)) return day;
  }
  return today;
}
