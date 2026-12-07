import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import type { Database } from '@/core/application/ports';
import { reminderSlots } from '@/modules/habits/domain/habits';
import type { Habit } from '@/modules/habits/application/contracts';
import { nativePlatform, type NativeReminder } from '../platform/native';

interface Scheduled {
  nativeId: string;
  habitId: string;
  revision: number;
  key: string;
}
interface Effect {
  id: string;
  ownerId: string;
  revision: number;
}
type ReminderHabit = Pick<Habit, 'id' | 'name' | 'reminder' | 'reminderRevision'> & {
  weekdaysMask: number;
};

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function notificationPermission(request = false): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('kitty_habits', {
      name: 'Привычки',
      importance: AndroidImportance.DEFAULT,
    });
  }
  const status = await Notifications.getPermissionsAsync();
  if (status.granted || status.ios?.status === IosAuthorizationStatus.PROVISIONAL) return true;
  if (!request || !status.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export class ReminderCoordinator {
  private running: Promise<void> | null = null;
  private requested = false;
  constructor(private readonly database: Database) {}

  run(): Promise<void> {
    this.requested = true;
    if (!this.running)
      this.running = (async () => {
        do {
          this.requested = false;
          await this.process();
        } while (this.requested);
      })().finally(() => {
        this.running = null;
      });
    return this.running;
  }

  private async list(): Promise<Scheduled[]> {
    if (Platform.OS === 'android') {
      if (!nativePlatform) throw new Error('Development build required');
      const specs = JSON.parse(await nativePlatform.listReminders()) as NativeReminder[];
      return specs.map((spec) => ({
        nativeId: spec.key,
        habitId: spec.habitId,
        revision: spec.revision,
        key: spec.key,
      }));
    }
    return (await Notifications.getAllScheduledNotificationsAsync()).flatMap((item) => {
      const data = item.content.data ?? {};
      return data.kitty === true &&
        typeof data.habitId === 'string' &&
        typeof data.key === 'string' &&
        typeof data.revision === 'number'
        ? [
            {
              nativeId: item.identifier,
              habitId: data.habitId,
              revision: data.revision,
              key: data.key,
            },
          ]
        : [];
    });
  }

  private async cancel(items: Scheduled[]) {
    for (const item of items) {
      if (Platform.OS === 'android') await nativePlatform!.cancelReminder(item.nativeId);
      else {
        await Notifications.cancelScheduledNotificationAsync(item.nativeId);
        await Notifications.dismissNotificationAsync(item.nativeId);
      }
    }
  }

  private async current(id: string) {
    return this.database.read(async (sql) => {
      const row = await sql.first<{
        id: string;
        name: string;
        reminderJson: string;
        reminderRevision: number;
        weekdaysMask: number;
      }>(
        `SELECT id,name,reminder_json AS reminderJson,reminder_revision AS reminderRevision,
        (SELECT weekdays_mask FROM habit_schedule_versions WHERE habit_id=habits.id ORDER BY effective_from DESC LIMIT 1) AS weekdaysMask
        FROM habits WHERE id=?`,
        [id],
      );
      return row ? { ...row, reminder: JSON.parse(row.reminderJson) as Habit['reminder'] } : null;
    });
  }

  private async status(habit: ReminderHabit, status: Habit['reminderStatus']) {
    await this.database.write(async (sql) => {
      const current = await sql.first<{ revision: number }>(
        'SELECT reminder_revision AS revision FROM habits WHERE id=?',
        [habit.id],
      );
      if (current?.revision === habit.reminderRevision) {
        await sql.run('INSERT OR REPLACE INTO settings VALUES(?,?)', [
          `reminder:${habit.id}`,
          JSON.stringify({ status }),
        ]);
      }
    });
  }

  async refresh(): Promise<void> {
    // Force stop clears AlarmManager requests but leaves preferences. Rearm on opening.
    if (Platform.OS === 'android') await nativePlatform?.restoreReminders();
    await this.database.write(async (sql) => {
      const habits = await sql.all<{ id: string; revision: number }>(
        'SELECT id,reminder_revision AS revision FROM habits',
      );
      for (const habit of habits) {
        await sql.run(
          "INSERT OR IGNORE INTO system_effects VALUES(?,?,'reconcile_reminders',?,?,'pending',0,NULL)",
          [`remind:${habit.id}:${habit.revision}`, habit.id, habit.revision, '{}'],
        );
      }
    });
    await this.run();
  }

  private async process(): Promise<void> {
    const effects = await this.database.read((sql) =>
      sql.all<Effect>(
        'SELECT id,owner_id AS ownerId,desired_revision AS revision FROM system_effects ORDER BY rowid',
      ),
    );
    for (const effect of effects) {
      const habit = await this.current(effect.ownerId);
      try {
        const scheduled = await this.list();
        const owned = scheduled.filter((item) => item.habitId === effect.ownerId);
        if (!habit) {
          await this.cancel(owned);
        } else if (habit.reminderRevision !== effect.revision) {
          // A newer durable effect owns this habit now.
        } else if (!habit.reminder.enabled) {
          await this.cancel(owned);
          await this.status(habit, 'off');
        } else {
          const slots = reminderSlots(habit.reminder);
          const mask = habit.weekdaysMask;
          const weekdays = Array.from({ length: 7 }, (_, i) => i).filter(
            (day) => mask & (1 << day),
          );
          const needed =
            slots.length * (Platform.OS === 'ios' && mask !== 127 ? weekdays.length : 1);
          if (!(await notificationPermission())) {
            await this.cancel(owned);
            await this.status(habit, 'denied');
          } else if (
            scheduled.length - owned.length + needed >
            (Platform.OS === 'ios' ? 60 : 500)
          ) {
            await this.cancel(owned);
            await this.status(habit, 'capacity');
          } else {
            const expectedKeys: string[] = [];
            for (const time of slots) {
              const days = Platform.OS === 'ios' && mask !== 127 ? weekdays : [-1];
              for (const day of days)
                expectedKeys.push(`${habit.id}:${habit.reminderRevision}:${time}:${day}`);
            }
            await this.cancel(owned.filter((item) => !expectedKeys.includes(item.key)));
            const existing = new Set(owned.map((item) => item.key));
            try {
              for (const key of expectedKeys) {
                if (existing.has(key)) continue;
                const current = await this.current(habit.id);
                if (!current || current.reminderRevision !== habit.reminderRevision) break;
                const parts = key.split(':');
                const day = Number(parts.at(-1));
                const hour = Number(parts.at(-3));
                const minute = Number(parts.at(-2));
                if (Platform.OS === 'android') {
                  await nativePlatform!.scheduleReminder(
                    JSON.stringify({
                      key,
                      habitId: habit.id,
                      revision: habit.reminderRevision,
                      hour,
                      minute,
                      mask,
                      title: habit.name,
                    }),
                  );
                } else {
                  const trigger =
                    day === -1
                      ? {
                          type: Notifications.SchedulableTriggerInputTypes.DAILY as const,
                          hour,
                          minute,
                        }
                      : {
                          type: Notifications.SchedulableTriggerInputTypes.WEEKLY as const,
                          weekday: ((day + 1) % 7) + 1,
                          hour,
                          minute,
                        };
                  await Notifications.scheduleNotificationAsync({
                    identifier: key,
                    content: {
                      title: habit.name,
                      body: 'Время для привычки 🐾',
                      data: {
                        kitty: true,
                        habitId: habit.id,
                        revision: habit.reminderRevision,
                        key,
                      },
                    },
                    trigger,
                  });
                }
                const latest = await this.current(habit.id);
                if (!latest || latest.reminderRevision !== habit.reminderRevision) {
                  await this.cancel((await this.list()).filter((item) => item.key === key));
                }
              }
              await this.status(habit, 'active');
            } catch (error) {
              await this.cancel(
                (await this.list()).filter(
                  (item) => item.habitId === habit.id && item.revision === habit.reminderRevision,
                ),
              );
              throw error;
            }
          }
        }
        await this.database.write(async (sql) => {
          await sql.run('DELETE FROM system_effects WHERE id=?', [effect.id]);
        });
      } catch {
        if (habit) await this.status(habit, 'error');
        await this.database.write(async (sql) => {
          await sql.run(
            "UPDATE system_effects SET status='failed',attempts=attempts+1 WHERE id=?",
            [effect.id],
          );
        });
      }
    }
    try {
      const pending = await this.list();
      await this.database.write(async (sql) => {
        const rows = await sql.all<{ id: string; revision: number }>(
          'SELECT id,reminder_revision AS revision FROM habits',
        );
        const revisions = new Map(rows.map((row) => [row.id, row.revision]));
        await sql.run('DELETE FROM notification_requests');
        for (const item of pending)
          await sql.run('INSERT INTO notification_requests VALUES(?,?,?,?,?,?)', [
            item.key,
            item.habitId,
            item.revision,
            item.nativeId,
            revisions.get(item.habitId) === item.revision ? 'active' : 'cancel_pending',
            new Date().toISOString(),
          ]);
      });
    } catch {
      /* Durable effects retry registration/cleanup on the next reconciliation. */
    }
  }
}
