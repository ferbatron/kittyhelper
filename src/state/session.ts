import { create } from 'zustand';
import { currentPeriod, localToday, type Period } from '@/core/domain/calendar';

interface Session {
  financeType: 'all' | 'expense' | 'income';
  categoryIds: string[];
  createdCategoryId: string | null;
  today: string;
  period: Period;
  selectedDay: string;
  scene: { module: 'finance' | 'habits'; token: number } | null;
  setPeriod(period: Period): void;
  setDay(day: string): void;
  enter(module: 'finance' | 'habits'): void;
  refreshToday(): void;
}
export const useSession = create<Session>((set, get) => ({
  financeType: 'all',
  categoryIds: [],
  createdCategoryId: null,
  today: localToday(),
  period: currentPeriod('month', localToday()),
  selectedDay: localToday(),
  scene: null,
  setPeriod: (period) => set({ period }),
  setDay: (selectedDay) => set({ selectedDay }),
  enter: (module) =>
    set({
      scene: { module, token: (get().scene?.token ?? 0) + 1 },
      ...(module === 'habits' ? { selectedDay: get().today } : {}),
    }),
  refreshToday: () => {
    const today = localToday();
    if (today !== get().today)
      set({ today, ...(get().selectedDay === get().today ? { selectedDay: today } : {}) });
  },
}));
