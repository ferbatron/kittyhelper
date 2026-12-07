import * as Crypto from 'expo-crypto';
import { getCalendars } from 'expo-localization';
import { localToday } from '@/core/domain/calendar';
import type { Environment } from '@/core/application/ports';

export const environment: Environment = {
  id: () => Crypto.randomUUID(),
  monotonic: () => performance.now(),
  hash: (value) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value),
  now: () => {
    const date = new Date();
    return {
      iso: date.toISOString(),
      today: localToday(date),
      time: date.toTimeString().slice(0, 8),
      timezone: getCalendars()[0]?.timeZone ?? 'UTC',
    };
  },
};
