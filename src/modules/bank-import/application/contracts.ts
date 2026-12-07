import type { BankEvent, ColumnMapping, Table } from '../domain/bank-event';
import type { OperationType } from '@/modules/finance/application/contracts';
import type { CommandContext } from '@/core/application/ports';

export interface ImportSource {
  id: string;
  name: string;
  externalAccountId?: string | null;
}
export interface ImportFile {
  name: string;
  sha256: string;
  table: Table;
  cleanup(): void;
}
export interface PreviewRow {
  index: number;
  event: BankEvent | null;
  error: string | null;
  state: 'new' | 'duplicate' | 'review' | 'invalid';
  selected: boolean;
  categoryId: string | null;
  type: OperationType;
  linkId: string | null;
  candidates: {
    id: string;
    categoryName: string;
    amountMinor: string;
    localDate: string;
    alreadyImported: boolean;
  }[];
}
export interface ImportSession {
  id: string;
  fileName: string;
  sha256: string;
  rows: PreviewRow[];
  sources: ImportSource[];
  version: number;
}
export interface ImportResult {
  createdOperations: number;
  linkedOperations: number;
  createdCategories: number;
  skippedRows: number;
  period: { from: string; to: string } | null;
}
export interface ImportClient {
  sources(): Promise<ImportSource[]>;
  prepare(
    file: ImportFile,
    mapping: ColumnMapping,
    sources: Record<string, ImportSource>,
    onProgress?: (count: number) => void,
    signal?: AbortSignal,
  ): Promise<ImportSession>;
  updateDecision(
    id: string,
    index: number,
    changes: Partial<Pick<PreviewRow, 'selected' | 'categoryId' | 'type' | 'linkId'>>,
  ): ImportSession;
  clearSelection(id: string): ImportSession;
  commit(session: ImportSession, context: CommandContext): Promise<ImportResult>;
  cancel(id: string): void;
}
