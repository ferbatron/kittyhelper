import type { FinanceRepository } from '@/modules/finance/application/ports';
import type { BankEvent } from '../domain/bank-event';
import type { ImportSource } from './contracts';

export interface ImportedIdentity {
  sourceId: string;
  externalId: string | null;
  fingerprint: string | null;
  occurrence: number | null;
  original: BankEvent;
}
export interface ImportWrite {
  eventId: string;
  operationId: string;
  event: BankEvent;
  occurrence: number | null;
  newOperation: { type: 'expense' | 'income'; categoryId: string } | null;
}
export interface BankRepository extends FinanceRepository {
  sources(): Promise<ImportSource[]>;
  ensureSource(source: ImportSource, now: string): Promise<void>;
  identities(events: BankEvent[]): Promise<ImportedIdentity[]>;
  manualCandidates(events: BankEvent[]): Promise<
    {
      id: string;
      localDate: string;
      type: string;
      amountMinor: string;
      categoryName: string;
      alreadyImported: boolean;
    }[]
  >;
  mapping(sourceId: string, type: string, nameKey: string): Promise<string | null>;
  saveMapping(sourceId: string, type: string, nameKey: string, categoryId: string): Promise<void>;
  createBatch(
    id: string,
    commandId: string,
    hash: string,
    created: number,
    linked: number,
    now: string,
  ): Promise<void>;
  insertRows(batchId: string, rows: ImportWrite[], now: string, timezone: string): Promise<void>;
}
