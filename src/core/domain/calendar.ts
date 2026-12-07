import { requireValue } from './errors';

export type LocalDate = string;
export type Period = { from: LocalDate; to: LocalDate };

function utcDate(value: LocalDate): Date {
  const [year = 0, month = 0, day = 0] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(12, 0, 0, 0);
  return date;
}

export function isLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  return utcDate(value).toISOString().slice(0, 10) === value;
}

export function assertDate(value: string): asserts value is LocalDate {
  requireValue(isLocalDate(value), 'Укажите корректную дату', 'date');
}

export function localToday(now = new Date()): LocalDate {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function addDays(value: LocalDate, days: number): LocalDate {
  const date = utcDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekday(value: LocalDate): number {
  return (utcDate(value).getUTCDay() + 6) % 7;
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return Math.round((utcDate(to).getTime() - utcDate(from).getTime()) / 86_400_000);
}

export function datesInPeriod(period: Period): LocalDate[] {
  const count = daysBetween(period.from, period.to) + 1;
  requireValue(count >= 0 && count <= 36_600, 'Слишком большой период');
  return Array.from({ length: count }, (_, index) => addDays(period.from, index));
}

export function currentPeriod(kind: 'day' | 'week' | 'month' | 'year', today: LocalDate): Period {
  const from =
    kind === 'day'
      ? today
      : kind === 'week'
        ? addDays(today, -weekday(today))
        : kind === 'month'
          ? `${today.slice(0, 7)}-01`
          : `${today.slice(0, 4)}-01-01`;
  return { from, to: today };
}

export function formatDate(value: LocalDate, full = false): string {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'UTC',
    day: 'numeric',
    month: full ? 'long' : 'short',
    ...(full ? { year: 'numeric' as const } : {}),
  }).format(utcDate(value));
}

export function periodLabel(period: Period): string {
  return period.from === period.to
    ? formatDate(period.from)
    : `${formatDate(period.from)} — ${formatDate(period.to)}`;
}

export function validatePeriod(period: Period): void {
  assertDate(period.from);
  assertDate(period.to);
  requireValue(period.from <= period.to, 'Начало периода должно быть раньше окончания');
}
