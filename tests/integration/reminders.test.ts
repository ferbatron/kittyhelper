import { fixture } from '../helpers/database';
import { ReminderCoordinator } from '../../src/infrastructure/notifications/reminders';
import type { NativeReminder } from '../../src/infrastructure/platform/native';

const mockState = { permission: true, fail: false, reminders: new Map<string, NativeReminder>() };
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: mockState.permission, canAskAgain: true })),
}));
jest.mock('../../src/infrastructure/platform/native', () => ({
  nativePlatform: {
    restoreReminders: async () => undefined,
    listReminders: async () => JSON.stringify([...mockState.reminders.values()]),
    scheduleReminder: async (json: string) => {
      if (mockState.fail) throw new Error('Injected OS failure');
      const spec = JSON.parse(json) as NativeReminder;
      mockState.reminders.set(spec.key, spec);
      return spec.key;
    },
    cancelReminder: async (key: string) => {
      mockState.reminders.delete(key);
    },
  },
}));

test('a saved habit survives OS failure; retry reconciles once, completion keeps reminders, deletion cancels', async () => {
  mockState.reminders.clear();
  mockState.permission = true;
  mockState.fail = true;
  const f = await fixture();
  try {
    const id = await f.habits.save(
      {
        name: 'Read',
        iconId: 'book-open',
        colorId: 'purple',
        weekdaysMask: 127,
        reminder: { enabled: true, mode: 'times', times: ['09:00', '18:30'] },
      },
      f.command(),
    );
    const coordinator = new ReminderCoordinator(f.db);
    await coordinator.run();
    expect((await f.habits.get(id)).reminderStatus).toBe('error');
    expect(await f.db.read((sql) => sql.first('SELECT id FROM system_effects'))).not.toBeNull();
    mockState.fail = false;
    await coordinator.refresh();
    await coordinator.refresh();
    expect(mockState.reminders.size).toBe(2);
    expect((await f.habits.get(id)).reminderStatus).toBe('active');
    await f.habits.setCompletion(id, '2026-03-10', true, f.command());
    await coordinator.refresh();
    expect(mockState.reminders.size).toBe(2);
    await f.habits.remove(id, 1, f.command());
    await coordinator.run();
    expect(mockState.reminders.size).toBe(0);
    expect(await f.db.read((sql) => sql.all('SELECT * FROM notification_requests'))).toEqual([]);
    expect(await f.db.read((sql) => sql.all('SELECT * FROM system_effects'))).toEqual([]);
  } finally {
    f.close();
  }
});

test('denying OS permission retains the habit and schedules no notifications', async () => {
  mockState.reminders.clear();
  mockState.permission = false;
  mockState.fail = false;
  const f = await fixture();
  try {
    const id = await f.habits.save(
      {
        name: 'Walk',
        iconId: 'sparkles',
        colorId: 'green',
        weekdaysMask: 127,
        reminder: { enabled: true, mode: 'times', times: ['10:00'] },
      },
      f.command(),
    );
    await new ReminderCoordinator(f.db).run();
    expect((await f.habits.get(id)).reminderStatus).toBe('denied');
    expect(mockState.reminders.size).toBe(0);
  } finally {
    f.close();
  }
});
