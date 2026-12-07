import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useApplication } from '@/bootstrap/provider';
import { useSession } from '@/state/session';
import { Screen, MiniAppTabs, AddButton } from '@/ui/screen';
import { Button, Card, EmptyState, IconButton, Loading, Select, Txt } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { YearGrid } from '@/ui/year-grid';
import { DateField } from '@/ui/date-field';
import { DayDetails } from '@/modules/habits/presentation/DayDetails';
import { HabitsMenu } from '@/modules/habits/presentation/shared';

export default function HabitStatisticsScreen() {
  const app = useApplication();
  const { colors } = useTheme();
  const today = useSession((state) => state.today);
  const currentYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(currentYear);
  const [habitId, setHabitId] = useState('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [calendarDate, setCalendarDate] = useState(today);
  const habits = useQuery({ queryKey: ['habits'], queryFn: () => app.habits.list() });
  const minYear = habits.data?.length
    ? Math.min(...habits.data.map((habit) => Number(habit.startDate.slice(0, 4))))
    : currentYear;
  const query = useQuery({
    queryKey: ['habits', 'statistics', year, habitId],
    queryFn: () => app.habits.statistics(year, habitId === 'all' ? undefined : habitId),
  });
  const stats = query.data;
  return (
    <Screen
      title="Статистика"
      module="habits"
      actions={<HabitsMenu />}
      footer={<MiniAppTabs module="habits" />}
      floating={
        <AddButton label="Создать привычку" onPress={() => router.push('/habits/edit-habit')} />
      }
    >
      <Select
        label="Привычка"
        value={habitId}
        options={[
          { value: 'all', label: 'Все привычки' },
          ...(habits.data ?? []).map((habit) => ({
            value: habit.id,
            label: habit.name,
            icon: habit.iconId,
          })),
        ]}
        onChange={setHabitId}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton
          icon="chevron-left"
          label="Предыдущий год"
          disabled={year <= minYear}
          onPress={() => setYear((value) => Math.max(minYear, value - 1))}
        />
        <Txt kind="title">{year}</Txt>
        <IconButton
          icon="chevron-right"
          label="Следующий год"
          disabled={year >= currentYear}
          onPress={() => setYear((value) => Math.min(currentYear, value + 1))}
        />
      </View>
      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <EmptyState
          title="Не удалось загрузить статистику"
          action={{
            label: 'Повторить',
            onPress: () => {
              void query.refetch();
            },
          }}
        />
      ) : (
        stats && (
          <>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Card style={{ flex: 1 }}>
                <Txt kind="caption" color={colors.textSecondary}>
                  Выполнено
                </Txt>
                <Txt kind="amount">{stats.completed}</Txt>
              </Card>
              <Card style={{ flex: 1 }}>
                <Txt kind="caption" color={colors.textSecondary}>
                  План на год
                </Txt>
                <Txt kind="amount">{stats.planned}</Txt>
              </Card>
            </View>
            <Card>
              <Txt kind="caption" color={colors.textSecondary}>
                Выполнение к сегодня: {stats.percentage === null ? '—' : `${stats.percentage}%`}
              </Txt>
              <YearGrid days={stats.days} today={today} onSelect={setSelected} />
            </Card>
            {!habits.data?.length && (
              <EmptyState
                title="Добавьте первую привычку"
                action={{ label: 'Создать', onPress: () => router.push('/habits/edit-habit') }}
              />
            )}
            <DateField
              label="Выбрать день в календаре"
              value={calendarDate}
              onChange={setCalendarDate}
            />
            <Button
              label="Подробнее о дне"
              variant="secondary"
              onPress={() => setSelected(calendarDate)}
            />
          </>
        )
      )}
      <View style={{ height: 56 }} />
      <DayDetails
        date={selected}
        habitId={habitId === 'all' ? undefined : habitId}
        onClose={() => setSelected(null)}
      />
    </Screen>
  );
}
