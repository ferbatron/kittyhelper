import Papa from 'papaparse';
import { AppError, requireValue } from '@/core/domain/errors';
import type { Table } from '@/modules/bank-import/domain/bank-event';

export function inspectWorkbook(bytes: Uint8Array) {
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return;
  requireValue(bytes[0] === 0x50 && bytes[1] === 0x4b, 'Файл не является XLS/XLSX');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  requireValue(end >= 0, 'Повреждённый Excel-контейнер');
  const entries = view.getUint16(end + 10, true);
  let position = view.getUint32(end + 16, true);
  requireValue(entries <= 2000, 'Слишком сложный Excel-файл');
  let inflated = 0;
  let workbook = false;
  for (let i = 0; i < entries; i++) {
    requireValue(
      position + 46 <= bytes.length && view.getUint32(position, true) === 0x02014b50,
      'Повреждённая структура Excel',
    );
    requireValue(
      (view.getUint16(position + 8, true) & 1) === 0,
      'Файлы с паролем не поддерживаются',
    );
    inflated += view.getUint32(position + 24, true);
    requireValue(
      inflated <= 100 * 1024 * 1024,
      'Распакованный файл больше 100 МиБ. Выберите меньший период',
    );
    const length = view.getUint16(position + 28, true);
    const name = String.fromCharCode(...bytes.subarray(position + 46, position + 46 + length));
    if (name === 'xl/workbook.xml' || name === 'xl/workbook.bin') workbook = true;
    requireValue(
      !name.includes('..') && !name.startsWith('/'),
      'Недопустимая структура контейнера',
    );
    position +=
      46 + length + view.getUint16(position + 30, true) + view.getUint16(position + 32, true);
  }
  requireValue(workbook, 'В ZIP нет таблицы Excel');
}

export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    return Array.from(bytes, (value) =>
      value < 128 ? String.fromCharCode(value) : CP1251[value - 128]!,
    ).join('');
  }
}

export function parseCsv(text: string, signal: AbortSignal): Promise<Table> {
  return new Promise((resolve, reject) => {
    const rows: string[][] = [];
    let parser: Papa.Parser | undefined;
    let failed = false;
    const abort = () => {
      failed = true;
      parser?.abort();
      reject(new AppError('CANCELLED', 'Импорт отменён'));
    };
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) {
      abort();
      return;
    }
    Papa.parse<string[]>(text, {
      skipEmptyLines: 'greedy',
      dynamicTyping: false,
      delimitersToGuess: [';', ',', '\t'],
      step(result, currentParser) {
        parser = currentParser;
        if (
          result.errors.some(
            (error) => error.code === 'MissingQuotes' || error.code === 'InvalidQuotes',
          ) ||
          result.data.length > 128 ||
          result.data.some((cell) => cell.length > 65536)
        ) {
          failed = true;
          currentParser.abort();
          reject(
            new AppError('IMPORT_UNSUPPORTED', 'Неверные кавычки или слишком большая строка CSV'),
          );
          return;
        }
        rows.push(result.data);
        if (rows.length > 50_001) {
          failed = true;
          currentParser.abort();
          reject(
            new AppError('IMPORT_UNSUPPORTED', 'Больше 50 000 операций. Выберите меньший период'),
          );
          return;
        }
        if (rows.length % 500 === 0) {
          currentParser.pause();
          setTimeout(() => {
            if (!signal.aborted && !failed) currentParser.resume();
          }, 0);
        }
      },
      complete() {
        signal.removeEventListener('abort', abort);
        if (failed) return;
        const headers = rows.shift();
        if (!headers?.length) {
          reject(new AppError('IMPORT_UNSUPPORTED', 'Файл пуст'));
          return;
        }
        resolve({ headers, rows });
      },
    });
  });
}

const CP1251 =
  'ЂЃ‚ѓ„…†‡€‰Љ‹ЊЌЋЏђ‘’“”•–—�™љ›њќћџ ЎўЈ¤Ґ¦§Ё©Є«¬­®Ї°±Ііґµ¶·ё№є»јЅѕїАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя';
