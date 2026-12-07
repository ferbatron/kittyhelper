import type { CommandRepository } from '@/core/application/commands';
import type { Habit, HabitInput } from './contracts';

export interface HabitsRepository extends CommandRepository {
  list(): Promise<Habit[]>;
  get(id: string): Promise<Habit | null>;
  put(
    id: string,
    input: HabitInput,
    today: string,
    now: string,
    preserveToday: boolean,
  ): Promise<void>;
  remove(id: string, revision: number): Promise<void>;
  setCompletion(id: string, date: string, completed: boolean, now: string): Promise<void>;
}
