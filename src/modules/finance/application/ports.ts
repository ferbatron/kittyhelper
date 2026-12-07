import type { CommandRepository } from '@/core/application/commands';
import type { Period } from '@/core/domain/calendar';
import type {
  Category,
  CategoryInput,
  Operation,
  OperationFilter,
  OperationInput,
  OperationType,
  Statistics,
} from './contracts';

export interface FinanceRepository extends CommandRepository {
  categories(type?: OperationType): Promise<Category[]>;
  category(id: string): Promise<Category | null>;
  putCategory(id: string, input: CategoryInput, nameKey: string, now: string): Promise<void>;
  categoryNameExists(type: OperationType, key: string, exceptId: string): Promise<boolean>;
  deleteCategory(id: string, replacementId: string | null, now: string): Promise<void>;
  operation(id: string, includeDeleted?: boolean): Promise<Operation | null>;
  operations(
    filter: OperationFilter,
  ): Promise<{ rows: Operation[]; nextCursor: OperationFilter['cursor'] }>;
  putOperation(
    id: string,
    input: OperationInput,
    now: { iso: string; timezone: string },
  ): Promise<void>;
  setDeleted(id: string, deleted: boolean, now: string): Promise<void>;
  isDeleted(id: string): Promise<boolean>;
  purgeOperation(id: string): Promise<void>;
  statistics(period: Period, type: OperationType): Promise<Statistics>;
  firstOperationDate(): Promise<string | null>;
}
