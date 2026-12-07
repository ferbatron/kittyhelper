import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useApplication } from '@/bootstrap/provider';
import { currentPeriod } from '@/core/domain/calendar';
import { formatMoney } from '@/core/domain/money';
import { isPlanned } from '@/modules/habits/domain/habits';
import { useSession } from '@/state/session';
import { Screen } from '@/ui/screen';
import { Icon } from '@/ui/icons';
import { IconButton, Txt } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export default function HomeScreen() {
  const { colors, dark } = useTheme();
  const app = useApplication();
  const today = useSession((state) => state.today);
  const { data: finance } = useQuery({
    queryKey: ['finance', 'home', today],
    queryFn: () => app.finance.statistics(currentPeriod('month', today), 'expense'),
  });
  const { data: habits = [] } = useQuery({
    queryKey: ['habits'],
    queryFn: () => app.habits.list(),
  });
  const planned = habits.filter((habit) => isPlanned(habit, today));
  const completed = planned.filter((habit) => habit.completions.includes(today)).length;
  const enter = (module: 'finance' | 'habits') => {
    router.push(module === 'finance' ? '/finance' : '/habits');
  };
  return (
    <Screen
      title="KittyHelper"
      actions={
        <IconButton icon="settings" label="Настройки" onPress={() => router.push('/settings')} />
      }
    >
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center', marginBottom: 4 }}>
        <Image
          source={require('../../assets/mascot.webp')}
          style={{ width: 60, height: 60 }}
          contentFit="contain"
          accessibilityLabel="Лавандовая кошка"
        />
        <View>
          <Txt kind="title">Всё под лапкой</Txt>
          <Txt kind="caption" color={colors.textSecondary}>
            Ваши финансы и привычки
          </Txt>
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        testID="open-finance"
        accessibilityLabel="Финансы"
        onPress={() => enter('finance')}
      >
        <LinearGradient
          colors={dark ? ['#493681', '#304A82'] : ['#6650D8', '#466DDB']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ borderRadius: 28, padding: 24, gap: 24 }}
        >
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Icon name="wallet" color="#FFFFFF" />
              <Txt kind="section" color="#FFFFFF">
                Финансы
              </Txt>
            </View>
            <Icon name="arrow-up-right" color="#FFFFFF" />
          </View>
          <View style={{ gap: 4 }}>
            <Txt kind="caption" color="#FFFFFF">
              Расходы за месяц
            </Txt>
            <Txt kind="amount" color="#FFFFFF">
              {finance ? formatMoney(finance.expense) : '—'}
            </Txt>
          </View>
          <Txt kind="caption" color="#FFFFFF">
            {finance && BigInt(finance.expense) > 0n
              ? 'Все операции и статистика'
              : 'Добавьте первую операцию'}
          </Txt>
        </LinearGradient>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        testID="open-habits"
        accessibilityLabel="Привычки"
        onPress={() => enter('habits')}
        style={{
          borderRadius: 28,
          padding: 24,
          gap: 24,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Icon name="habits" color={colors.primary} />
            <Txt kind="section">Привычки</Txt>
          </View>
          <Icon name="arrow-up-right" color={colors.primary} />
        </View>
        <View style={{ gap: 8 }}>
          <Txt kind="amount">
            {planned.length ? `${completed} из ${planned.length}` : 'Начните с малого'}
          </Txt>
          <Txt kind="caption" color={colors.textSecondary}>
            {planned.length
              ? 'Выполнено сегодня'
              : habits.length
                ? 'Сегодня нет запланированных привычек'
                : 'Создайте первую привычку'}
          </Txt>
        </View>
        {planned.length > 0 && (
          <View style={{ height: 6, backgroundColor: colors.surfaceSecondary, borderRadius: 3 }}>
            <View
              style={{
                width: `${(completed / planned.length) * 100}%`,
                height: 6,
                backgroundColor: colors.primary,
                borderRadius: 3,
              }}
            />
          </View>
        )}
      </Pressable>
    </Screen>
  );
}
