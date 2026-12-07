import { useMemo, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useAction, useApplication } from '@/bootstrap/provider';
import { useSession } from '@/state/session';
import { isPlanned, reminderSlots, yearStatistics } from '@/modules/habits/domain/habits';
import { scheduleLabel } from '@/modules/habits/presentation/shared';
import { Screen, Menu } from '@/ui/screen';
import { Button, Card, CategoryBadge, EmptyState, Loading, Txt } from '@/ui/components';
import { DateField } from '@/ui/date-field';
import { YearGrid } from '@/ui/year-grid';
import { useTheme } from '@/ui/theme';
import { useToast } from '@/ui/toast';

export default function HabitDetailScreen() {
  const { id = '', date } = useLocalSearchParams<{ id: string; date?: string }>();
  const app = useApplication();
  const { colors } = useTheme();
  const toast = useToast();
  const today = useSession((state) => state.today);
  const [selectedDate, setSelectedDate] = useState(date ?? today);
  const query = useQuery({ queryKey: ['habits', 'detail', id], queryFn: () => app.habits.get(id) });
  const habit = query.data;
  const mark = useAction(() =>
    app.habits.setCompletion(id, selectedDate, !habit!.completions.includes(selectedDate), {
      commandId: app.env.id(),
    }),
  );
  const remove = useAction(
    () => app.habits.remove(id, habit!.revision, { commandId: app.env.id() }),
    true,
  );
  const year = Number(selectedDate.slice(0, 4));
  const stats = useMemo(
    () => yearStatistics(habit ? [habit] : [], year, today),
    [habit, year, today],
  );
  const canMark = Boolean(habit && isPlanned(habit, selectedDate) && selectedDate <= today);
  return (
    <Screen
      title="Привычка"
      back
      module="habits"
      actions={
        habit ? (
          <Menu
            items={[
              {
                label: 'Изменить',
                icon: 'habits',
                onPress: () => router.push({ pathname: '/habits/edit-habit', params: { id } }),
              },
              {
                label: 'Удалить привычку',
                icon: 'trash',
                danger: true,
                onPress: () =>
                  Alert.alert(
                    `Удалить «${habit.name}»?`,
                    'Привычка, история и напоминания будут удалены.',
                    [
                      { text: 'Отмена', style: 'cancel' },
                      {
                        text: 'Удалить',
                        style: 'destructive',
                        onPress: () => {
                          void remove
                            .mutateAsync(undefined)
                            .then(() => {
                              if (router.canGoBack()) router.back();
                              else router.replace('/habits');
                              toast('Привычка удалена');
                            })
                            .catch(() => undefined);
                        },
                      },
                    ],
                  ),
              },
            ]}
          />
        ) : null
      }
    >
      {query.isPending ? (
        <Loading />
      ) : !habit ? (
        <EmptyState
          title="Привычка удалена или не найдена"
          action={{ label: 'К привычкам', onPress: () => router.replace('/habits') }}
        />
      ) : (
        <>
          <Card>
            <CategoryBadge icon={habit.iconId} colorId={habit.colorId} />
            <Txt kind="title">{habit.name}</Txt>
            <Txt color={colors.textSecondary}>
              {scheduleLabel(habit.schedules.at(-1)!.weekdaysMask)}
            </Txt>
            {habit.reminder.enabled && (
              <>
                <Txt
                  kind="caption"
                  color={habit.reminderStatus === 'active' ? colors.textSecondary : colors.warning}
                >
                  {habit.reminderStatus === 'active'
                    ? `Напоминания: ${reminderSlots(habit.reminder).join(', ')}`
                    : habit.reminderStatus === 'capacity'
                      ? 'Слишком много напоминаний — уменьшите частоту'
                      : 'Напоминания не включены'}
                </Txt>
                {habit.reminderStatus !== 'active' && (
                  <>
                    <Button
                      label="Повторить включение"
                      variant="secondary"
                      onPress={() => {
                        void app.reminders.refresh().then(() => query.refetch());
                      }}
                    />
                    <Button
                      label="Настройки устройства"
                      variant="ghost"
                      onPress={() => {
                        void Linking.openSettings();
                      }}
                    />
                  </>
                )}
              </>
            )}
          </Card>
          <DateField label="Отметка за день" value={selectedDate} onChange={setSelectedDate} />
          <Button
            label={
              habit.completions.includes(selectedDate) ? 'Снять отметку' : 'Готово за этот день'
            }
            icon="check"
            disabled={!canMark}
            loading={mark.isPending}
            onPress={() => mark.mutate(undefined)}
          />
          {!canMark && (
            <Txt kind="caption" color={colors.textSecondary}>
              {selectedDate > today
                ? 'Будущее нельзя отметить'
                : 'На этот день привычка не запланирована'}
            </Txt>
          )}
          <Card>
            <Txt kind="section">{year} год</Txt>
            <Txt kind="caption" color={colors.textSecondary}>
              Выполнено {stats.completed} · план {stats.planned}
            </Txt>
            <YearGrid days={stats.days} today={today} onSelect={setSelectedDate} />
          </Card>
          <Button
            label="Изменить привычку"
            variant="secondary"
            onPress={() => router.push({ pathname: '/habits/edit-habit', params: { id } })}
          />
        </>
      )}
    </Screen>
  );
}
