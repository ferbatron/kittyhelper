import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useAction, useApplication } from '@/bootstrap/provider';
import { useTheme } from '@/ui/theme';
import { CategoryBadge, Txt } from '@/ui/components';
import { Icon } from '@/ui/icons';
import { Menu } from '@/ui/screen';
import { isPlanned, reminderSlots } from '../domain/habits';
import type { Habit } from '../application/contracts';
import { useSession } from '@/state/session';

export const weekdayLabels = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
export function scheduleLabel(mask: number) {
  return mask === 127
    ? 'Каждый день'
    : weekdayLabels.filter((_, index) => mask & (1 << index)).join(', ');
}
export function HabitsMenu() {
  return (
    <Menu
      items={[{ label: 'Все привычки', icon: 'list', onPress: () => router.push('/habits/all') }]}
    />
  );
}
export function HabitRow({
  habit,
  date,
  showCheck = true,
  onOpen,
}: {
  habit: Habit;
  date: string;
  showCheck?: boolean;
  onOpen?: () => void;
}) {
  const { colors } = useTheme();
  const app = useApplication();
  const today = useSession((state) => state.today);
  const completed = habit.completions.includes(date);
  const canCheck = isPlanned(habit, date) && date <= today;
  const mutation = useAction(() =>
    app.habits.setCompletion(habit.id, date, !completed, { commandId: app.env.id() }),
  );
  const slots = reminderSlots(habit.reminder);
  const warning = habit.reminder.enabled && habit.reminderStatus !== 'active';
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 14,
        borderRadius: 24,
        minHeight: 80,
        backgroundColor: completed ? colors.primarySoft : colors.surface,
      }}
    >
      <CategoryBadge icon={habit.iconId} colorId={habit.colorId} />
      <Pressable
        style={{ flex: 1, minHeight: 48, justifyContent: 'center' }}
        accessibilityRole="button"
        accessibilityLabel={`Открыть привычку ${habit.name}`}
        onPress={() => {
          onOpen?.();
          router.push({ pathname: '/habits/habit', params: { id: habit.id, date } });
        }}
      >
        <Txt style={{ fontWeight: '500' }}>{habit.name}</Txt>
        <Txt kind="caption" color={warning ? colors.warning : colors.textSecondary}>
          {warning
            ? 'Напоминания не включены'
            : slots.length
              ? `В ${slots.join(', ')}`
              : scheduleLabel(habit.schedules.at(-1)?.weekdaysMask ?? 127)}
        </Txt>
      </Pressable>
      {showCheck && (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`${completed ? 'Снять отметку' : 'Выполнить'}: ${habit.name}`}
          accessibilityState={{ checked: completed, disabled: !canCheck || mutation.isPending }}
          disabled={!canCheck || mutation.isPending}
          onPress={() => mutation.mutate(undefined)}
          style={{
            width: 48,
            height: 48,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: canCheck ? 1 : 0.4,
          }}
        >
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              borderWidth: completed ? 0 : 1.5,
              borderColor: colors.controlBorder,
              backgroundColor: completed ? colors.primary : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {completed && <Icon name="check" size={20} color={colors.onPrimary} />}
          </View>
        </Pressable>
      )}
    </View>
  );
}
