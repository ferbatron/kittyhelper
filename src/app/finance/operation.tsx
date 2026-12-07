import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useAction, useApplication } from '@/bootstrap/provider';
import { formatDate } from '@/core/domain/calendar';
import { formatMoney } from '@/core/domain/money';
import { Screen, Menu } from '@/ui/screen';
import { Button, Card, CategoryBadge, EmptyState, Loading, Txt } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { useToast } from '@/ui/toast';

export default function OperationScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const app = useApplication();
  const { colors } = useTheme();
  const toast = useToast();
  const query = useQuery({
    queryKey: ['finance', 'operation', id],
    queryFn: () => app.finance.operation(id),
  });
  const remove = useAction((revision: number) =>
    app.finance.deleteOperation(id, revision, { commandId: app.env.id() }),
  );
  const restore = useAction(() => app.finance.restoreOperation(id, { commandId: app.env.id() }));
  const item = query.data;
  return (
    <Screen
      title="Операция"
      back
      actions={
        item ? (
          <Menu
            items={[
              {
                label: 'Удалить операцию',
                icon: 'trash',
                danger: true,
                onPress: () =>
                  Alert.alert(
                    'Удалить операцию?',
                    `${formatMoney(item.amountMinor)} · ${formatDate(item.localDate)}${item.origin === 'tbank' ? '\nПовторный импорт не восстановит эту операцию.' : ''}`,
                    [
                      { text: 'Отмена', style: 'cancel' },
                      {
                        text: 'Удалить',
                        style: 'destructive',
                        onPress: () => {
                          void remove
                            .mutateAsync(item.revision)
                            .then(() => {
                              router.back();
                              toast('Удалено', {
                                label: 'Отменить',
                                run: () => restore.mutate(undefined),
                              });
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
      ) : !item ? (
        <EmptyState title="Операция не найдена" />
      ) : (
        <>
          <Card>
            <CategoryBadge icon={item.iconId} colorId={item.colorId} />
            <Txt kind="amount" color={item.type === 'expense' ? colors.danger : colors.success}>
              {formatMoney(item.amountMinor, item.type)}
            </Txt>
            <Txt kind="section">{item.categoryName}</Txt>
            <Txt color={colors.textSecondary}>
              {formatDate(item.localDate, true)}
              {item.localTime ? ` · ${item.localTime.slice(0, 5)}` : ''}
            </Txt>
          </Card>
          {item.note && (
            <Card>
              <Txt>{item.note}</Txt>
            </Card>
          )}
          {item.origin === 'tbank' && (
            <Card>
              <Txt kind="caption" color={colors.textSecondary}>
                Импорт из Т-Банка
              </Txt>
              {item.bankDescription && <Txt>{item.bankDescription}</Txt>}
            </Card>
          )}
          <Button
            label="Изменить"
            onPress={() => router.push({ pathname: '/finance/edit-operation', params: { id } })}
          />
        </>
      )}
    </Screen>
  );
}
