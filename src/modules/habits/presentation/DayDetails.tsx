import { Modal, FlatList, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useApplication } from '@/bootstrap/provider';
import { formatDate } from '@/core/domain/calendar';
import { isPlanned } from '../domain/habits';
import { HabitRow } from './shared';
import { Button, EmptyState, Txt } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export function DayDetails({
  date,
  habitId,
  onClose,
}: {
  date: string | null;
  habitId?: string | undefined;
  onClose: () => void;
}) {
  const app = useApplication();
  const { colors } = useTheme();
  const query = useQuery({ queryKey: ['habits'], queryFn: () => app.habits.list() });
  const habits = (query.data ?? []).filter(
    (habit) => (!habitId || habit.id === habitId) && date && isPlanned(habit, date),
  );
  const completed = habits.filter((habit) => date && habit.completions.includes(date)).length;
  return (
    <Modal visible={Boolean(date)} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' }}>
        <View
          style={{
            maxHeight: '85%',
            backgroundColor: colors.surfaceElevated,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            padding: 20,
            gap: 16,
          }}
        >
          <Txt kind="title">{date ? formatDate(date, true) : ''}</Txt>
          <Txt kind="caption" color={colors.textSecondary}>
            Выполнено {completed} из {habits.length}
          </Txt>
          <FlatList
            style={{ flexGrow: 0 }}
            data={habits}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ gap: 8 }}
            renderItem={({ item }) => <HabitRow habit={item} date={date!} onOpen={onClose} />}
            ListEmptyComponent={<EmptyState title="Нет запланированных привычек" />}
          />
          <Button label="Готово" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
