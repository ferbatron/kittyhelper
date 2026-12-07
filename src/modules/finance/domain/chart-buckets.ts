import { addDays, daysBetween, weekday, type Period } from '@/core/domain/calendar';

export function chartBuckets(days: { localDate: string; amountMinor: string }[], period: Period) {
  const span = daysBetween(period.from, period.to) + 1;
  const mode = span <= 31 ? 'day' : span <= 120 ? 'week' : span <= 3660 ? 'month' : 'year';
  const key = (date: string) =>
    mode === 'day'
      ? date
      : mode === 'week'
        ? addDays(date, -weekday(date))
        : mode === 'month'
          ? `${date.slice(0, 7)}-01`
          : `${date.slice(0, 4)}-01-01`;
  const advance = (date: string) => {
    if (mode === 'day' || mode === 'week') return addDays(date, mode === 'day' ? 1 : 7);
    const year = Number(date.slice(0, 4)),
      month = Number(date.slice(5, 7));
    return mode === 'year'
      ? `${year + 1}-01-01`
      : month === 12
        ? `${year + 1}-01-01`
        : `${date.slice(0, 4)}-${String(month + 1).padStart(2, '0')}-01`;
  };
  const totals = new Map<string, bigint>();
  for (let date = key(period.from); date <= period.to; date = advance(date)) totals.set(date, 0n);
  for (const day of days) {
    if (day.localDate < period.from || day.localDate > period.to) continue;
    const bucket = key(day.localDate);
    totals.set(bucket, (totals.get(bucket) ?? 0n) + BigInt(day.amountMinor));
  }
  return [...totals].map(([date, amount]) => ({
    date,
    amount,
    mode,
    from: date < period.from ? period.from : date,
    to: advance(date) > period.to ? period.to : addDays(advance(date), -1),
  }));
}
