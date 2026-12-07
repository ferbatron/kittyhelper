import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useApplication } from '@/bootstrap/provider';
import { daysBetween } from '@/core/domain/calendar';
import { formatMoney } from '@/core/domain/money';
import { useSession } from '@/state/session';
import { CategoryAmount, FinanceMenu, openCategory } from '@/modules/finance/presentation/shared';
import { Screen, MiniAppTabs, AddButton } from '@/ui/screen';
import { Card, EmptyState, Loading, Segments, Txt } from '@/ui/components';
import { PeriodPicker } from '@/ui/period-picker';
import { FinanceChart } from '@/ui/finance-chart';
import { useTheme } from '@/ui/theme';

export default function FinanceStatisticsScreen() {
  const app = useApplication();
  const { colors } = useTheme();
  const period = useSession((state) => state.period);
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const query = useQuery({
    queryKey: ['finance', 'statistics', period, type],
    queryFn: () => app.finance.statistics(period, type),
  });
  const stats = query.data;
  const total = stats ? (type === 'expense' ? stats.expense : stats.income) : '0';
  return (
    <Screen
      title="Статистика"
      module="finance"
      actions={<FinanceMenu />}
      footer={<MiniAppTabs module="finance" />}
      floating={
        <AddButton
          label="Добавить операцию"
          onPress={() => router.push({ pathname: '/finance/edit-operation', params: { type } })}
        />
      }
    >
      <PeriodPicker />
      <Segments
        value={type}
        options={[
          { value: 'expense', label: 'Расходы' },
          { value: 'income', label: 'Доходы' },
        ]}
        onChange={setType}
      />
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
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Показать среднее за день"
              onPress={() => {
                const count = BigInt(daysBetween(period.from, period.to) + 1);
                Alert.alert('Среднее за день', formatMoney((BigInt(total) + count / 2n) / count));
              }}
            >
              <Card>
                <Txt kind="caption" color={colors.textSecondary}>
                  {type === 'expense' ? 'Потрачено' : 'Получено'}
                </Txt>
                <Txt kind="amount">{formatMoney(total)}</Txt>
                <Txt kind="caption" color={colors.textSecondary}>
                  Операций: {stats.count}
                </Txt>
              </Card>
            </Pressable>
            {stats.count ? (
              <>
                <Card>
                  <FinanceChart days={stats.days} period={period} />
                </Card>
                <View style={{ gap: 12 }}>
                  <Txt kind="section">По категориям</Txt>
                  <Card>
                    {stats.categories.map((item) => (
                      <CategoryAmount
                        key={item.categoryId}
                        item={item}
                        total={total}
                        onPress={() => openCategory(item.categoryId, type)}
                      />
                    ))}
                  </Card>
                </View>
              </>
            ) : (
              <EmptyState title="Нет операций за этот период" />
            )}
          </>
        )
      )}
      <View style={{ height: 56 }} />
    </Screen>
  );
}
