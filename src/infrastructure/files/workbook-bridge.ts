import { AppError } from '@/core/domain/errors';
import type { Table } from '@/modules/bank-import/domain/bank-event';

export interface WorkbookJob {
  base64: string;
  chooseSheet: (names: string[]) => Promise<string>;
  resolve: (table: Table) => void;
  reject: (error: Error) => void;
  signal: AbortSignal;
}
let listener: ((job: WorkbookJob | null) => void) | null = null;
let active: WorkbookJob | null = null;

export function subscribeWorkbook(handler: (job: WorkbookJob | null) => void) {
  listener = handler;
  handler(active);
  return () => {
    listener = null;
  };
}
export function finishWorkbook() {
  active = null;
  listener?.(null);
}
export function readWorkbook(
  base64: string,
  chooseSheet: WorkbookJob['chooseSheet'],
  signal: AbortSignal,
): Promise<Table> {
  if (active) return Promise.reject(new AppError('CONFLICT', 'Другой файл ещё обрабатывается'));
  return new Promise((resolve, reject) => {
    const abort = () => {
      finishWorkbook();
      reject(new AppError('CANCELLED', 'Импорт отменён'));
    };
    const cleanup = () => signal.removeEventListener('abort', abort);
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener('abort', abort, { once: true });
    active = {
      base64,
      chooseSheet,
      signal,
      resolve: (table) => {
        cleanup();
        finishWorkbook();
        resolve(table);
      },
      reject: (error) => {
        cleanup();
        finishWorkbook();
        reject(error);
      },
    };
    listener?.(active);
  });
}
