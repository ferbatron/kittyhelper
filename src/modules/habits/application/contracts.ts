import type { CommandContext } from '@/core/application/ports';
import type { HabitPlan, ReminderConfig, yearStatistics } from '../domain/habits';

export interface Habit extends HabitPlan {
  id: string;
  name: string;
  iconId: string;
  colorId: string;
  revision: number;
  reminder: ReminderConfig;
  reminderRevision: number;
  reminderStatus: 'off' | 'active' | 'pending' | 'denied' | 'capacity' | 'error';
}
export interface HabitInput {
  id?: string;
  expectedRevision?: number;
  name: string;
  iconId: string;
  colorId: string;
  weekdaysMask: number;
  reminder: ReminderConfig;
}
export interface HabitsClient {
  list(): Promise<Habit[]>;
  get(id: string): Promise<Habit>;
  save(input: HabitInput, context: CommandContext): Promise<string>;
  remove(id: string, revision: number, context: CommandContext): Promise<void>;
  setCompletion(
    id: string,
    date: string,
    completed: boolean,
    context: CommandContext,
  ): Promise<void>;
  statistics(year: number, habitId?: string): Promise<ReturnType<typeof yearStatistics>>;
}
