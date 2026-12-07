import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { CategoryBadge, Txt } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { formatMoney, percentage } from '@/core/domain/money';
import { Menu } from '@/ui/screen';
import type { CategoryTotal, Operation } from '../application/contracts';
import { useSession } from '@/state/session';

export function FinanceMenu() {
  return (
    <Menu
      items={[
        {
          label: 'Импорт из Т-Банка',
          icon: 'download',
          onPress: () => router.push('/finance/import'),
        },
        { label: 'Категории', icon: 'shapes', onPress: () => router.push('/finance/categories') },
      ]}
    />
  );
}
export function OperationRow({ operation }: { operation: Operation }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/finance/operation', params: { id: operation.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${operation.categoryName}, ${formatMoney(operation.amountMinor, operation.type)}`}
      style={{
        minHeight: 72,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
      }}
    >
      <CategoryBadge icon={operation.iconId} colorId={operation.colorId} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={{ fontWeight: '500' }}>{operation.categoryName}</Txt>
        <Txt kind="caption" color={colors.textSecondary} numberOfLines={1}>
          {operation.note ||
            operation.bankDescription ||
            (operation.type === 'expense' ? 'Расход' : 'Доход')}
        </Txt>
      </View>
      <Txt
        style={{
          fontWeight: '600',
          fontVariant: ['tabular-nums'],
          flexShrink: 1,
          textAlign: 'right',
        }}
        color={operation.type === 'expense' ? colors.danger : colors.success}
      >
        {formatMoney(operation.amountMinor, operation.type)}
      </Txt>
    </Pressable>
  );
}
export function CategoryAmount({
  item,
  total,
  onPress,
}: {
  item: CategoryTotal;
  total: string;
  onPress: () => void;
}) {
  const { colors, categoryColor } = useTheme();
  const percent = percentage(item.amountMinor, total);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 8 }}
    >
      <CategoryBadge icon={item.iconId} colorId={item.colorId} />
      <View style={{ flex: 1, gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Txt kind="caption" style={{ flex: 1, fontWeight: '500' }}>
            {item.name}
          </Txt>
          <Txt kind="caption">{formatMoney(item.amountMinor)}</Txt>
        </View>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: colors.surfaceSecondary }}>
          <View
            style={{
              height: 4,
              borderRadius: 2,
              width: `${Math.min(percent, 100)}%`,
              backgroundColor: categoryColor(item.colorId),
            }}
          />
        </View>
      </View>
      <Txt kind="small" color={colors.textSecondary}>
        {Math.round(percent)}%
      </Txt>
    </Pressable>
  );
}
export function openCategory(categoryId: string, type: 'expense' | 'income') {
  useSession.setState({ financeType: type, categoryIds: [categoryId] });
  router.replace('/finance/operations');
}
