import { requireValue } from './errors';

export const MAX_AMOUNT_MINOR = 99_999_999_999n;

export function parseMoney(input: string): string {
  const value = input.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  requireValue(/^\d+(?:\.\d{1,2})?$/.test(value), 'Введите сумму с точностью до копейки', 'amount');
  const [whole = '0', fraction = ''] = value.split('.');
  const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  requireValue(
    minor > 0n && minor <= MAX_AMOUNT_MINOR,
    'Сумма должна быть от 0,01 до 999 999 999,99 ₽',
    'amount',
  );
  return minor.toString();
}

export function validMinor(value: string): number {
  requireValue(/^\d+$/.test(value), 'Некорректная сумма', 'amount');
  const amount = BigInt(value);
  requireValue(
    amount > 0n && amount <= MAX_AMOUNT_MINOR,
    'Сумма вне допустимого диапазона',
    'amount',
  );
  return Number(amount);
}

export function formatMoney(value: string | bigint, signed?: 'expense' | 'income'): string {
  const minor = BigInt(value);
  const absolute = minor < 0n ? -minor : minor;
  const whole = (absolute / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  const cents = absolute % 100n;
  const sign = signed === 'expense' || minor < 0n ? '−' : signed === 'income' ? '+' : '';
  return `${sign}${whole}${cents ? `,${cents.toString().padStart(2, '0')}` : ''}\u00a0₽`;
}

export function moneyInput(value: string): string {
  const amount = BigInt(value);
  return `${amount / 100n},${(amount % 100n).toString().padStart(2, '0')}`;
}

export function percentage(part: string | bigint, total: string | bigint): number {
  const denominator = BigInt(total);
  return denominator === 0n ? 0 : Number((BigInt(part) * 10_000n) / denominator) / 100;
}
