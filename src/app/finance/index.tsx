import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useApplication } from '@/bootstrap/provider';
import { formatMoney } from '@/core/domain/money';
import { useSession } from '@/state/session';
import { Screen, MiniAppTabs, AddButton } from '@/ui/screen';
import { Button, Card, EmptyState, Loading, Txt } from '@/ui/components';
import { PeriodPicker } from '@/ui/period-picker';
import { useTheme } from '@/ui/theme';
import {
  CategoryAmount,
  FinanceMenu,
  openCategory,
  OperationRow,
} from '@/modules/finance/presentation/shared';

export default function OverviewScreen() {
  const app = useApplication();
  const { colors } = useTheme();
  const period = useSession((state) => state.period);
  const stats = useQuery({
    queryKey: ['finance', 'statistics', period, 'expense'],
    queryFn: () => app.finance.statistics(period, 'expense'),
  });
  const operations = useQuery({
    queryKey: ['finance', 'recent', period],
    queryFn: () => app.finance.operations({ period, limit: 5 }),
  });
  return (
    <Screen
      title="Финансы"
      module="finance"
      actions={<FinanceMenu />}
      footer={<MiniAppTabs module="finance" />}
      floating={
        <AddButton
          label="Добавить операцию"
          onPress={() => router.push('/finance/edit-operation')}
        />
      }
    >
      <PeriodPicker />
      {stats.isPending ? (
        <Loading />
      ) : stats.error ? (
        <EmptyState
          title="Не удалось загрузить данные"
          action={{
            label: 'Повторить',
            onPress: () => {
              void stats.refetch();
            },
          }}
        />
      ) : (
        <>
          <Card>
            <View style={{ gap: 4 }}>
              <Txt kind="caption" color={colors.textSecondary}>
                Расходы
              </Txt>
              <Txt kind="amount">{formatMoney(stats.data.expense)}</Txt>
            </View>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingTop: 12,
                borderTopWidth: 1,
                borderTopColor: colors.border,
              }}
            >
              <View>
                <Txt kind="caption" color={colors.textSecondary}>
                  Доходы
                </Txt>
                <Txt kind="section" color={colors.success}>
                  {formatMoney(stats.data.income)}
                </Txt>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Txt kind="caption" color={colors.textSecondary}>
                  Разница
                </Txt>
                <Txt kind="section">{formatMoney(stats.data.difference)}</Txt>
              </View>
            </View>
          </Card>
          {stats.data.categories.length > 0 && (
            <View style={{ gap: 12 }}>
              <Txt kind="section">На что уходит</Txt>
              <Card>
                {stats.data.categories.slice(0, 3).map((item) => (
                  <CategoryAmount
                    key={item.categoryId}
                    item={item}
                    total={stats.data.expense}
                    onPress={() => openCategory(item.categoryId, 'expense')}
                  />
                ))}
              </Card>
            </View>
          )}
        </>
      )}
      {operations.data?.rows.length ? (
        <View style={{ gap: 12 }}>
          <Txt kind="section">Последние операции</Txt>
          <Card>
            {operations.data.rows.map((operation) => (
              <OperationRow key={operation.id} operation={operation} />
            ))}
            <Button
              label="Все операции"
              variant="ghost"
              onPress={() => router.replace('/finance/operations')}
            />
          </Card>
        </View>
      ) : (
        !operations.isPending && (
          <EmptyState
            title="Пока нет операций"
            action={{ label: 'Добавить', onPress: () => router.push('/finance/edit-operation') }}
            secondary={{
              label: 'Импорт из Т-Банка',
              onPress: () => router.push('/finance/import'),
            }}
          />
        )
      )}
      <View style={{ height: 56 }} />
    </Screen>
  );
}
