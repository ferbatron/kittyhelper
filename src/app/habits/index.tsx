import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useApplication } from '@/bootstrap/provider';
import { addDays, formatDate, weekday } from '@/core/domain/calendar';
import { isPlanned, reminderSlots } from '@/modules/habits/domain/habits';
import { HabitRow, HabitsMenu, weekdayLabels } from '@/modules/habits/presentation/shared';
import { useSession } from '@/state/session';
import { Screen, MiniAppTabs, AddButton } from '@/ui/screen';
import { Button, Card, EmptyState, IconButton, Loading, Txt } from '@/ui/components';
import { DateField } from '@/ui/date-field';
import { useTheme } from '@/ui/theme';

export default function HabitsTodayScreen() {
  const app = useApplication();
  const { colors } = useTheme();
  const { selectedDay, today, setDay } = useSession();
  const query = useQuery({ queryKey: ['habits'], queryFn: () => app.habits.list() });
  const habits = (query.data ?? [])
    .filter((habit) => isPlanned(habit, selectedDay))
    .sort((a, b) =>
      (reminderSlots(a.reminder)[0] ?? '99:99').localeCompare(
        reminderSlots(b.reminder)[0] ?? '99:99',
      ),
    );
  const completed = habits.filter((habit) => habit.completions.includes(selectedDay)).length;
  const monday = addDays(selectedDay, -weekday(selectedDay));
  return (
    <Screen
      title="Привычки"
      module="habits"
      scroll={false}
      actions={<HabitsMenu />}
      footer={<MiniAppTabs module="habits" />}
      floating={
        <AddButton label="Создать привычку" onPress={() => router.push('/habits/edit-habit')} />
      }
    >
      <FlatList
        data={habits}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 20, gap: 10, paddingBottom: 88 }}
        ListHeaderComponent={
          <View style={{ gap: 16, marginBottom: 8 }}>
            <DateField
              label={selectedDay === today ? 'Сегодня' : 'Выбранный день'}
              value={selectedDay}
              onChange={setDay}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <IconButton
                icon="chevron-left"
                label="Предыдущая неделя"
                onPress={() => setDay(addDays(selectedDay, -7))}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {weekdayLabels.map((label, index) => {
                  const date = addDays(monday, index);
                  return (
                    <Pressable
                      key={label}
                      accessibilityRole="button"
                      accessibilityLabel={formatDate(date, true)}
                      accessibilityState={{ selected: date === selectedDay }}
                      onPress={() => setDay(date)}
                      style={{
                        minWidth: 44,
                        minHeight: 68,
                        borderRadius: 18,
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                        backgroundColor: date === selectedDay ? colors.primary : colors.surface,
                        marginRight: 4,
                      }}
                    >
                      <Txt
                        kind="small"
                        color={date === selectedDay ? colors.onPrimary : colors.textSecondary}
                      >
                        {label}
                      </Txt>
                      <Txt
                        color={date === selectedDay ? colors.onPrimary : colors.textPrimary}
                        style={{ fontWeight: '600' }}
                      >
                        {Number(date.slice(-2))}
                      </Txt>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <IconButton
                icon="chevron-right"
                label="Следующая неделя"
                onPress={() => setDay(addDays(selectedDay, 7))}
              />
            </View>
            {selectedDay !== today && (
              <Button label="Сегодня" variant="ghost" onPress={() => setDay(today)} />
            )}
            {habits.length > 0 && (
              <Card>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <Txt kind="section">
                    {completed === habits.length && selectedDay <= today
                      ? 'Всё на сегодня'
                      : 'Маленькие шаги'}
                  </Txt>
                  <Txt color={colors.primary}>
                    {completed} из {habits.length}
                  </Txt>
                </View>
                <View
                  style={{ height: 4, borderRadius: 2, backgroundColor: colors.surfaceSecondary }}
                >
                  <View
                    style={{
                      width: `${(completed / habits.length) * 100}%`,
                      height: 4,
                      borderRadius: 2,
                      backgroundColor: colors.primary,
                    }}
                  />
                </View>
              </Card>
            )}
          </View>
        }
        ListEmptyComponent={
          query.isPending ? (
            <Loading />
          ) : query.error ? (
            <EmptyState
              title="Не удалось загрузить привычки"
              action={{
                label: 'Повторить',
                onPress: () => {
                  void query.refetch();
                },
              }}
            />
          ) : query.data?.length ? (
            <EmptyState
              title="На этот день всё свободно"
              secondary={{ label: 'Все привычки', onPress: () => router.push('/habits/all') }}
            />
          ) : (
            <EmptyState
              title="Первая привычка?"
              action={{
                label: 'Создать привычку',
                onPress: () => router.push('/habits/edit-habit'),
              }}
            />
          )
        }
        renderItem={({ item }) => <HabitRow habit={item} date={selectedDay} />}
      />
    </Screen>
  );
}
