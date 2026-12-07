import type { CommandContext, Environment } from './ports';
import { AppError } from '../domain/errors';

export interface CommandRepository {
  receipt(id: string): Promise<{ type: string; hash: string; result: string } | null>;
  saveReceipt(id: string, type: string, hash: string, result: string, now: string): Promise<void>;
}
export interface Store<R> {
  read<T>(work: (repository: R) => Promise<T>): Promise<T>;
  write<T>(work: (repository: R) => Promise<T>): Promise<T>;
}

export async function runCommand<R extends CommandRepository, T>(
  store: Store<R>,
  env: Environment,
  type: string,
  input: unknown,
  context: CommandContext,
  work: (repository: R) => Promise<T>,
): Promise<T> {
  const hash = await env.hash(JSON.stringify(input));
  return store.write(async (repository) => {
    const receipt = await repository.receipt(context.commandId);
    if (receipt) {
      if (receipt.type !== type || receipt.hash !== hash) {
        throw new AppError('CONFLICT', 'Это действие уже было выполнено с другими данными');
      }
      return JSON.parse(receipt.result) as T;
    }
    const result = await work(repository);
    await repository.saveReceipt(
      context.commandId,
      type,
      hash,
      JSON.stringify(result ?? null),
      env.now().iso,
    );
    return result;
  });
}
