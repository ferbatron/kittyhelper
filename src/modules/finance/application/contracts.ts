import type { Period } from '@/core/domain/calendar';
import type { CommandContext } from '@/core/application/ports';

export type OperationType = 'expense' | 'income';
export interface Category {
  id: string;
  type: OperationType;
  name: string;
  iconId: string;
  colorId: string;
  isFallback: boolean;
  revision: number;
  usageCount: number;
}
export interface Operation {
  id: string;
  type: OperationType;
  amountMinor: string;
  categoryId: string;
  categoryName: string;
  iconId: string;
  colorId: string;
  localDate: string;
  localTime: string | null;
  note: string | null;
  origin: 'manual' | 'tbank';
  revision: number;
  bankDescription: string | null;
}
export interface OperationInput {
  id?: string;
  expectedRevision?: number;
  type: OperationType;
  amountMinor: string;
  categoryId: string;
  localDate: string;
  localTime: string | null;
  note: string | null;
}
export interface CategoryInput {
  id?: string;
  expectedRevision?: number;
  type: OperationType;
  name: string;
  iconId: string;
  colorId: string;
}
export interface OperationFilter {
  period: Period;
  type?: OperationType | undefined;
  categoryIds?: string[] | undefined;
  cursor?: { localDate: string; localTime: string; id: string } | undefined;
  limit?: number | undefined;
}
export interface CategoryTotal {
  categoryId: string;
  name: string;
  iconId: string;
  colorId: string;
  amountMinor: string;
}
export interface Statistics {
  income: string;
  expense: string;
  difference: string;
  count: number;
  categories: CategoryTotal[];
  days: { localDate: string; amountMinor: string }[];
}
export interface FinanceClient {
  categories(type?: OperationType): Promise<Category[]>;
  saveCategory(input: CategoryInput, context: CommandContext): Promise<string>;
  deleteCategory(
    id: string,
    replacementId: string | null,
    revision: number,
    context: CommandContext,
  ): Promise<void>;
  operation(id: string): Promise<Operation>;
  operations(
    filter: OperationFilter,
  ): Promise<{ rows: Operation[]; nextCursor: OperationFilter['cursor'] }>;
  saveOperation(input: OperationInput, context: CommandContext): Promise<string>;
  deleteOperation(id: string, revision: number, context: CommandContext): Promise<void>;
  restoreOperation(id: string, context: CommandContext): Promise<void>;
  statistics(period: Period, type: OperationType): Promise<Statistics>;
  firstOperationDate(): Promise<string | null>;
}
