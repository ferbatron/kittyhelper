import { parseMoney, formatMoney, percentage } from '../../src/core/domain/money';
import { chartBuckets } from '../../src/modules/finance/domain/chart-buckets';
import {
  addDays,
  datesInPeriod,
  isLocalDate,
  weekday,
  currentPeriod,
} from '../../src/core/domain/calendar';
import { yearStatistics, isPlanned, reminderSlots } from '../../src/modules/habits/domain/habits';
import {
  bankFingerprint,
  detectMapping,
  normalizeBankRow,
} from '../../src/modules/bank-import/domain/bank-event';

describe('exact money', () => {
  test('chart fills empty days and clips partial weeks without losing exact sums', () => {
    const daily = chartBuckets([{ localDate: '2026-03-02', amountMinor: '9007199254740993' }], {
      from: '2026-03-01',
      to: '2026-03-03',
    });
    expect(daily.map((item) => item.amount)).toEqual([0n, 9007199254740993n, 0n]);
    const weekly = chartBuckets([], { from: '2026-03-03', to: '2026-04-20' });
    expect(weekly[0]!.from).toBe('2026-03-03');
    expect(weekly.at(-1)!.to).toBe('2026-04-20');
  });
  test('decimal strings never pass through floating point', () => {
    expect(BigInt(parseMoney('0,10')) + BigInt(parseMoney('0.20'))).toBe(30n);
    expect(parseMoney('999 999 999,99')).toBe('99999999999');
    expect(() => parseMoney('1000000000')).toThrow();
    expect(() => parseMoney('1.999')).toThrow();
    expect(() => parseMoney('0')).toThrow();
  });
  test('formats totals above JS safe integer', () => {
    expect(formatMoney('99999999999999999999')).toBe(
      '999\u00a0999\u00a0999\u00a0999\u00a0999\u00a0999,99\u00a0₽',
    );
    expect(formatMoney('0')).toBe('0\u00a0₽');
    expect(percentage('25', '100')).toBe(25);
  });
});
describe('calendar and yearly plans', () => {
  test('real Gregorian dates, leap years, Monday-based weeks', () => {
    expect(isLocalDate('2026-02-29')).toBe(false);
    expect(isLocalDate('2028-02-29')).toBe(true);
    expect(isLocalDate('2026-02-30')).toBe(false);
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(weekday('2026-03-09')).toBe(0);
    expect(currentPeriod('week', '2026-03-10')).toEqual({ from: '2026-03-09', to: '2026-03-10' });
    expect(datesInPeriod({ from: '2028-01-01', to: '2028-12-31' })).toHaveLength(366);
  });
  test('plan starts at creation and excludes future days from completion ratio', () => {
    const habit = {
      startDate: '2026-03-01',
      schedules: [{ effectiveFrom: '2026-03-01', weekdaysMask: 127 }],
      overrides: [],
      completions: Array.from({ length: 8 }, (_, i) => addDays('2026-03-01', i)),
    };
    const stats = yearStatistics([habit], 2026, '2026-03-10');
    expect(stats.planned).toBe(306);
    expect(stats.due).toBe(10);
    expect(stats.completed).toBe(8);
    expect(stats.percentage).toBe(80);
    expect(yearStatistics([habit, habit], 2026, '2026-03-10').planned).toBe(612);
    expect(isPlanned(habit, '2026-02-28')).toBe(false);
  });
  test('calendar-day exception survives schedule edits', () => {
    const habit = {
      startDate: '2026-03-01',
      schedules: [
        { effectiveFrom: '2026-03-01', weekdaysMask: 127 },
        { effectiveFrom: '2026-03-10', weekdaysMask: 1 },
      ],
      overrides: ['2026-03-10'],
      completions: [],
    };
    expect(isPlanned(habit, '2026-03-09')).toBe(true);
    expect(isPlanned(habit, '2026-03-10')).toBe(true);
    expect(isPlanned(habit, '2026-03-11')).toBe(false);
  });
  test('hourly reminders compile to local time slots', () => {
    expect(
      reminderSlots({ enabled: true, mode: 'interval', from: '09:00', to: '21:00', hours: 4 }),
    ).toEqual(['09:00', '13:00', '17:00', '21:00']);
    expect(() =>
      reminderSlots({ enabled: true, mode: 'interval', from: '21:00', to: '09:00', hours: 4 }),
    ).toThrow();
    expect(() =>
      reminderSlots({ enabled: true, mode: 'times', times: ['09:00', '09:00'] }),
    ).toThrow();
  });
});
describe('bank normalization', () => {
  const mapping = {
    ...detectMapping([
      'Дата операции',
      'Сумма платежа',
      'Валюта платежа',
      'Категория',
      'Описание',
      'Статус',
    ]),
    confirmRub: false,
    confirmSettled: false,
  };
  test('RUB settlement, signed direction, precision and status', () => {
    const row = ['01.03.2026 12:30:15', '-1 250,50', 'RUB', 'Продукты', ' Магазин  42 ', 'OK'];
    const event = normalizeBankRow(row, mapping, 'source', 0, '2026-03-10');
    expect(event.amountMinor).toBe('125050');
    expect(event.type).toBe('expense');
    expect(event.localTime).toBe('12:30:15');
    expect(
      normalizeBankRow(
        ['01.03.2026', '100', 'RUB', 'Зарплата', '', 'OK'],
        mapping,
        'source',
        1,
        '2026-03-10',
      ).localTime,
    ).toBeNull();
    expect(() =>
      normalizeBankRow([...row.slice(0, 5), 'pending'], mapping, 'source', 0, '2026-03-10'),
    ).toThrow();
    expect(() =>
      normalizeBankRow(
        ['01.03.2026', '100', 'USD', '', '', 'OK'],
        mapping,
        'source',
        1,
        '2026-03-10',
      ),
    ).toThrow();
    expect(bankFingerprint({ ...event, description: 'Магазин 42' })).toBe(event.fingerprint);
  });
});
