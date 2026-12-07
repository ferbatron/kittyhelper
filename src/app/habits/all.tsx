import { FlatList } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useApplication } from '@/bootstrap/provider';
import { useSession } from '@/state/session';
import { Screen } from '@/ui/screen';
import { Button, EmptyState, Loading } from '@/ui/components';
import { HabitRow } from '@/modules/habits/presentation/shared';

export default function AllHabitsScreen() {
  const app = useApplication();
  const today = useSession((state) => state.today);
  const query = useQuery({ queryKey: ['habits'], queryFn: () => app.habits.list() });
  return (
    <Screen
      title="Все привычки"
      back
      scroll={false}
      footer={
        <Button
          label="Создать привычку"
          icon="plus"
          onPress={() => router.push('/habits/edit-habit')}
        />
      }
    >
      <FlatList
        data={query.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 20, gap: 10 }}
        ListEmptyComponent={
          query.isPending ? <Loading /> : <EmptyState title="Пока нет привычек" />
        }
        renderItem={({ item }) => <HabitRow habit={item} date={today} showCheck={false} />}
      />
    </Screen>
  );
}
