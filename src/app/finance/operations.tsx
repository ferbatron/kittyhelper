import { useState } from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useApplication } from '@/bootstrap/provider';
import { formatDate } from '@/core/domain/calendar';
import { useSession } from '@/state/session';
import type { OperationFilter } from '@/modules/finance/application/contracts';
import { FinanceMenu, OperationRow } from '@/modules/finance/presentation/shared';
import { Screen, MiniAppTabs, AddButton } from '@/ui/screen';
import { Button, Chip, EmptyState, Loading, Segments, Txt } from '@/ui/components';
import { PeriodPicker } from '@/ui/period-picker';
import { useTheme } from '@/ui/theme';
import { Icon } from '@/ui/icons';

export default function OperationsScreen() {
  const app = useApplication();
  const { colors } = useTheme();
  const { period, financeType, categoryIds, today } = useSession();
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState(categoryIds);
  const categories = useQuery({
    queryKey: ['finance', 'categories'],
    queryFn: () => app.finance.categories(),
  });
  const query = useInfiniteQuery({
    queryKey: ['finance', 'operations', period, financeType, [...categoryIds].sort()],
    initialPageParam: undefined as OperationFilter['cursor'],
    queryFn: ({ pageParam }) =>
      app.finance.operations({
        period,
        type: financeType === 'all' ? undefined : financeType,
        categoryIds,
        cursor: pageParam,
      }),
    getNextPageParam: (page) => page.nextCursor,
  });
  const rows = query.data?.pages.flatMap((page) => page.rows) ?? [];
  const filteredCategories = (categories.data ?? []).filter(
    (category) => financeType === 'all' || category.type === financeType,
  );
  return (
    <Screen
      title="Операции"
      module="finance"
      scroll={false}
      actions={<FinanceMenu />}
      footer={<MiniAppTabs module="finance" />}
      floating={
        <AddButton
          label="Добавить операцию"
          onPress={() =>
            router.push({
              pathname: '/finance/edit-operation',
              params: {
                type: financeType === 'income' ? 'income' : 'expense',
                categoryId: categoryIds.length === 1 ? categoryIds[0]! : '',
              },
            })
          }
        />
      }
    >
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 80 }}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
        }}
        ListHeaderComponent={
          <View style={{ gap: 16, paddingVertical: 20 }}>
            <PeriodPicker />
            <Segments
              value={financeType}
              options={[
                { value: 'all', label: 'Все' },
                { value: 'expense', label: 'Расходы' },
                { value: 'income', label: 'Доходы' },
              ]}
              onChange={(type) =>
                useSession.setState({
                  financeType: type,
                  categoryIds: categoryIds.filter((id) =>
                    categories.data?.some(
                      (category) =>
                        category.id === id && (type === 'all' || category.type === type),
                    ),
                  ),
                })
              }
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip
                label={categoryIds.length ? `Категории: ${categoryIds.length}` : 'Все категории'}
                icon="shapes"
                selected={categoryIds.length > 0}
                onPress={() => {
                  setDraft(categoryIds);
                  setFilterOpen(true);
                }}
              />
              {(categoryIds.length > 0 || financeType !== 'all') && (
                <Chip
                  label="Сбросить"
                  onPress={() => useSession.setState({ financeType: 'all', categoryIds: [] })}
                />
              )}
            </View>
          </View>
        }
        ListEmptyComponent={
          query.isPending ? (
            <Loading />
          ) : query.error ? (
            <EmptyState
              title="Не удалось загрузить операции"
              action={{
                label: 'Повторить',
                onPress: () => {
                  void query.refetch();
                },
              }}
            />
          ) : (
            <EmptyState
              title="Нет операций за этот период"
              action={{ label: 'Добавить', onPress: () => router.push('/finance/edit-operation') }}
              secondary={{
                label: 'Сбросить фильтры',
                onPress: () => useSession.setState({ financeType: 'all', categoryIds: [] }),
              }}
            />
          )
        }
        ListFooterComponent={query.isFetchingNextPage ? <Loading /> : undefined}
        renderItem={({ item, index }) => (
          <View>
            {rows[index - 1]?.localDate !== item.localDate && (
              <Txt
                kind="caption"
                color={colors.textSecondary}
                style={{ marginTop: 20, marginBottom: 8 }}
              >
                {item.localDate === today ? 'Сегодня' : formatDate(item.localDate, true)}
              </Txt>
            )}
            <View
              style={{
                backgroundColor: colors.surface,
                borderRadius: 20,
                paddingHorizontal: 14,
                marginBottom: 4,
              }}
            >
              <OperationRow operation={item} />
            </View>
          </View>
        )}
      />
      <Modal
        visible={filterOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterOpen(false)}
      >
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
            <Txt kind="title">Категории</Txt>
            <FlatList
              data={filteredCategories}
              keyExtractor={(item) => item.id}
              style={{ flexGrow: 0 }}
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: draft.includes(item.id) }}
                  onPress={() =>
                    setDraft((ids) =>
                      ids.includes(item.id)
                        ? ids.filter((id) => id !== item.id)
                        : [...ids, item.id],
                    )
                  }
                  style={{ minHeight: 56, flexDirection: 'row', gap: 12, alignItems: 'center' }}
                >
                  <Icon name={item.iconId} color={colors.primary} />
                  <Txt style={{ flex: 1 }}>
                    {item.name}
                    {financeType === 'all'
                      ? item.type === 'income'
                        ? ' · доход'
                        : ' · расход'
                      : ''}
                  </Txt>
                  {draft.includes(item.id) && <Icon name="check" color={colors.primary} />}
                </Pressable>
              )}
            />
            <Button
              label="Применить"
              onPress={() => {
                useSession.setState({ categoryIds: draft });
                setFilterOpen(false);
              }}
            />
            <Button label="Отмена" variant="ghost" onPress={() => setFilterOpen(false)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
