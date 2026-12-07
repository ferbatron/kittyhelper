export type ErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'STORAGE'
  | 'IMPORT_UNSUPPORTED'
  | 'IMPORT_REVIEW_REQUIRED'
  | 'CANCELLED';

export class AppError extends Error {
  readonly field: string | undefined;

  constructor(
    readonly code: ErrorCode,
    message: string,
    field?: string,
  ) {
    super(message);
    this.name = 'AppError';
    this.field = field;
  }
}

export function requireValue(
  condition: unknown,
  message: string,
  field?: string,
): asserts condition {
  if (!condition) throw new AppError('VALIDATION', message, field);
}

export function errorMessage(error: unknown): string {
  return error instanceof AppError
    ? error.message
    : 'Не удалось выполнить действие. Попробуйте ещё раз.';
}
