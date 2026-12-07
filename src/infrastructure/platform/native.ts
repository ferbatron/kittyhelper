import { requireOptionalNativeModule } from 'expo-modules-core';

export interface NativeReminder {
  key: string;
  habitId: string;
  revision: number;
  hour: number;
  minute: number;
  mask: number;
  title: string;
}
interface KittyPlatform {
  scheduleReminder(spec: string): Promise<string>;
  cancelReminder(key: string): Promise<void>;
  listReminders(): Promise<string>;
  restoreReminders(): Promise<void>;
  excludeFromBackup(path: string): Promise<boolean>;
}

export const nativePlatform = requireOptionalNativeModule<KittyPlatform>('KittyPlatform');
