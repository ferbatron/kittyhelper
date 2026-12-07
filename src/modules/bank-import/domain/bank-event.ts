import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { isLocalDate } from '@/core/domain/calendar';
import { AppError, requireValue } from '@/core/domain/errors';
import { parseMoney } from '@/core/domain/money';
import { cleanDescription } from '@/core/domain/names';
import type { OperationType } from '@/modules/finance/application/contracts';

export interface Table {
  headers: string[];
  rows: string[][];
  formulaRows?: number[];
}
export interface ColumnMapping {
  date: number;
  amount: number;
  debit: number;
  credit: number;
  direction: number;
  currency: number;
  category: number;
  description: number;
  externalId: number;
  status: number;
  card: number;
  account: number;
  confirmRub: boolean;
  confirmSettled: boolean;
  dateFormat: 'russian' | 'iso';
}
export interface BankEvent {
  rowIndex: number;
  sourceId: string;
  externalId: string | null;
  fingerprint: string;
  localDate: string;
  localTime: string | null;
  type: OperationType;
  amountMinor: string;
  description: string;
  categoryName: string;
  card: string | null;
  needsReview: boolean;
}

const aliases: Record<
  Exclude<keyof ColumnMapping, 'confirmRub' | 'confirmSettled' | 'dateFormat'>,
  string[]
> = {
  date: ['дата операции', 'operation date', 'date', 'дата'],
  amount: ['сумма платежа', 'сумма в валюте счета', 'сумма операции', 'amount', 'сумма'],
  debit: ['списание', 'дебет', 'расход'],
  credit: ['зачисление', 'кредит', 'доход'],
  direction: ['тип операции', 'направление', 'type'],
  currency: ['валюта платежа', 'валюта счета', 'валюта операции', 'валюта', 'currency'],
  category: ['категория', 'category'],
  description: ['описание', 'назначение платежа', 'description'],
  externalId: ['идентификатор операции', 'id операции', 'operation id', 'transaction id'],
  status: ['статус', 'status'],
  card: ['номер карты', 'карта', 'card'],
  account: ['номер счета', 'имя счета', 'счет', 'account'],
};

export function detectMapping(headers: string[]): ColumnMapping {
  const normalized = headers.map((value) =>
    value
      .replace(/^\uFEFF/, '')
      .trim()
      .toLowerCase()
      .replace(/ё/g, 'е'),
  );
  const indexes = Object.fromEntries(
    Object.entries(aliases).map(([key, names]) => [
      key,
      names.map((name) => normalized.indexOf(name)).find((index) => index >= 0) ?? -1,
    ]),
  );
  return {
    ...indexes,
    confirmRub: false,
    confirmSettled: false,
    dateFormat: 'russian',
  } as ColumnMapping;
}

export function parseBankDate(input: string, format: ColumnMapping['dateFormat']) {
  const value = input.trim();
  const match =
    format === 'russian'
      ? /^(\d{2})\.(\d{2})\.(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value)
      : /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value);
  requireValue(match, 'Не удалось прочитать дату. Проверьте формат');
  const localDate =
    format === 'russian'
      ? `${match[3]}-${match[2]}-${match[1]}`
      : `${match[1]}-${match[2]}-${match[3]}`;
  requireValue(isLocalDate(localDate), 'Некорректная дата');
  const localTime = match[4] ? `${match[4]}:${match[5]}:${match[6] ?? '00'}` : null;
  requireValue(
    !localTime || /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(localTime),
    'Некорректное время',
  );
  return { localDate, localTime };
}

export function bankFingerprint(
  event: Omit<
    BankEvent,
    'fingerprint' | 'rowIndex' | 'categoryName' | 'needsReview' | 'externalId'
  >,
): string {
  const canonical = JSON.stringify([
    1,
    event.sourceId,
    event.localDate,
    event.localTime,
    event.localTime ? 'second' : 'day',
    event.type,
    event.amountMinor,
    'RUB',
    cleanDescription(event.description),
    event.card,
  ]);
  return bytesToHex(sha256(utf8ToBytes(canonical)));
}

export function normalizeBankRow(
  row: string[],
  mapping: ColumnMapping,
  sourceId: string,
  rowIndex: number,
  today: string,
): BankEvent {
  const cell = (index: number) => (index >= 0 ? (row[index] ?? '').trim() : '');
  requireValue(mapping.date >= 0, 'Не сопоставлена дата');
  const dates = parseBankDate(cell(mapping.date), mapping.dateFormat);
  requireValue(dates.localDate <= today, 'Дата операции в будущем');
  const currency = cell(mapping.currency).toUpperCase();
  requireValue(
    ['RUB', 'RUR', '₽', 'РУБ', 'РУБ.'].includes(currency) || (!currency && mapping.confirmRub),
    'Валюта не поддерживается или не указана',
  );
  const status = cell(mapping.status).toLowerCase();
  if (/отмен|отклон|ожидан|pending|fail|cancel|reject/.test(status))
    throw new AppError('VALIDATION', 'Операция не проведена');
  requireValue(
    mapping.status >= 0 || mapping.confirmSettled,
    'Подтвердите, что операции проведены',
  );
  let amount = cell(mapping.amount);
  let direction: OperationType | null = null;
  if (mapping.debit >= 0 || mapping.credit >= 0) {
    const debit = cell(mapping.debit).replace(/[\s\u00a0]/g, '');
    const credit = cell(mapping.credit).replace(/[\s\u00a0]/g, '');
    const nonzero = (value: string) => value && !/^[-+]?0+(?:[,.]0+)?$/.test(value);
    requireValue(
      !(nonzero(debit) && nonzero(credit)),
      'В строке одновременно списание и зачисление',
    );
    direction = nonzero(debit) ? 'expense' : 'income';
    amount = nonzero(debit) ? debit : credit;
  }
  if (!direction && mapping.direction >= 0) {
    const value = cell(mapping.direction).toLowerCase();
    if (/расход|списан|дебет|expense|debit/.test(value)) direction = 'expense';
    else if (/доход|пополн|зачисл|кредит|income|credit/.test(value)) direction = 'income';
    else throw new AppError('VALIDATION', 'Не удалось определить направление операции');
  }
  direction ??= /^\s*[-−]/.test(amount) ? 'expense' : 'income';
  const amountMinor = parseMoney(amount.replace(/^\s*[-+−]/, ''));
  const description = cleanDescription(cell(mapping.description));
  const base = {
    ...dates,
    type: direction,
    amountMinor,
    description,
    sourceId,
    card: cell(mapping.card) || null,
  };
  return {
    ...base,
    rowIndex,
    externalId: cell(mapping.externalId) || null,
    fingerprint: bankFingerprint(base),
    categoryName: cell(mapping.category),
    needsReview:
      /перевод|transfer/.test(`${description} ${cell(mapping.category)}`.toLowerCase()) ||
      Boolean(
        status &&
        !['ok', 'успешно', 'исполнено', 'проведено', 'completed', 'success', 'выполнено'].includes(
          status,
        ),
      ),
  };
}
