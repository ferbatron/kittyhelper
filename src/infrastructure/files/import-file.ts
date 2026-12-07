import * as DocumentPicker from 'expo-document-picker';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { AppError, requireValue } from '@/core/domain/errors';
import type { ImportFile } from '@/modules/bank-import/application/contracts';
import type { Table } from '@/modules/bank-import/domain/bank-event';
import { readWorkbook } from './workbook-bridge';
import { decodeText, inspectWorkbook, parseCsv } from './table-readers';

const MAX_BYTES = 20 * 1024 * 1024;
const CACHE = new Directory(Paths.cache, 'kitty-import');

export function cleanImportCache() {
  if (CACHE.exists) CACHE.delete();
  CACHE.create({ intermediates: true, idempotent: true });
}

export async function pickImportFile(
  signal: AbortSignal,
  chooseSheet: (names: string[]) => Promise<string>,
): Promise<ImportFile | null> {
  const selected = await DocumentPicker.getDocumentAsync({
    type: [
      'text/*',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/octet-stream',
    ],
    copyToCacheDirectory: true,
  });
  if (selected.canceled) return null;
  const asset = selected.assets[0]!;
  requireValue(
    /\.(csv|tsv|txt|xlsx|xls)$/i.test(asset.name),
    'Выберите CSV, XLSX или XLS с операциями',
  );
  const picked = new File(asset.uri);
  requireValue(picked.size <= MAX_BYTES, 'Файл больше 20 МиБ. Выберите меньший период');
  CACHE.create({ intermediates: true, idempotent: true });
  const file = new File(CACHE, `${Crypto.randomUUID()}.${asset.name.split('.').at(-1)}`);
  const cleanup = () => {
    if (file.exists) file.delete();
    if (picked.uri.startsWith(Paths.cache.uri) && picked.exists) picked.delete();
  };
  try {
    await picked.copy(file);
    const bytes = await file.bytes();
    requireValue(bytes.length <= MAX_BYTES, 'Файл больше 20 МиБ');
    const digest = new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes));
    const sha256 = Array.from(digest, (value) => value.toString(16).padStart(2, '0')).join('');
    if (signal.aborted) throw new AppError('CANCELLED', 'Импорт отменён');
    let table: Table;
    if (/\.xlsx?$/i.test(asset.name)) {
      inspectWorkbook(bytes);
      table = await readWorkbook(await file.base64(), chooseSheet, signal);
    } else {
      requireValue(!bytes.includes(0), 'Файл не является текстовой CSV-таблицей');
      table = await parseCsv(decodeText(bytes), signal);
    }
    return { name: asset.name, sha256, table, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}
