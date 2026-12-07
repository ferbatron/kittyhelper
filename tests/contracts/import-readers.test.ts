import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as XLSX from 'xlsx';
import {
  decodeText,
  inspectWorkbook,
  parseCsv,
} from '../../src/infrastructure/files/table-readers';

describe('file adapters', () => {
  test('CSV supports quotes, newlines, BOM and decimal comma', async () => {
    const table = await parseCsv(
      '\uFEFFДата;Описание;Сумма\r\n01.03.2026;"Магазин; \"\"Пример\"\"\nСтрока";-1250,50\r\n',
      new AbortController().signal,
    );
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]![1]).toBe('Магазин; "Пример"\nСтрока');
    expect(table.rows[0]![2]).toBe('-1250,50');
  });
  test('decodes both UTF-8 and Windows-1251', () => {
    expect(
      decodeText(
        new Uint8Array([0xd0, 0x9f, 0xd1, 0x80, 0xd0, 0xb8, 0xd0, 0xb2, 0xd0, 0xb5, 0xd1, 0x82]),
      ),
    ).toBe('Привет');
    expect(decodeText(new Uint8Array([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2]))).toBe('Привет');
  });
  test('cancelled CSV cannot return a partial table', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(parseCsv('a;b\n1;2', controller.signal)).rejects.toMatchObject({
      code: 'CANCELLED',
    });
  });
  test('workbook worker preserves Excel dates and flags formula rows', () => {
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Дата операции', 'Сумма', 'Категория'],
      [46000, -12.5, 'Кафе'],
      [46001, -10, 'Дом'],
    ]);
    sheet.B3 = { t: 'n', v: -10, f: '-5*2' };
    XLSX.utils.book_append_sheet(workbook, sheet, 'Операции');
    const base64 = XLSX.write(workbook, { type: 'base64', bookType: 'xlsx' });
    const bytes = new Uint8Array(Buffer.from(base64, 'base64'));
    expect(() => inspectWorkbook(bytes)).not.toThrow();
    const messages: { type: string; [key: string]: unknown }[] = [];
    const window: {
      ReactNativeWebView: { postMessage: (message: string) => void };
      readWorkbook?: (value: string) => void;
      readSheet?: (name: string) => void;
    } = { ReactNativeWebView: { postMessage: (message) => messages.push(JSON.parse(message)) } };
    runInNewContext(readFileSync('scripts/workbook-worker.js', 'utf8'), { window, XLSX });
    window.readWorkbook!(base64);
    window.readSheet!('Операции');
    const rows = messages.find((message) => message.type === 'rows')!;
    expect(rows.rows).toEqual([
      ['09.12.2025', '-12.5', 'Кафе'],
      ['10.12.2025', '-10', 'Дом'],
    ]);
    expect(rows.formulaRows).toEqual([1]);
    expect(messages.at(-1)?.type).toBe('done');
  });
  test('a renamed PDF is not an Excel workbook', () => {
    expect(() => inspectWorkbook(new Uint8Array(Buffer.from('%PDF-1.7')))).toThrow();
  });
});
