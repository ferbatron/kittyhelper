import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { formatDate, type Period } from '@/core/domain/calendar';
import { chartBuckets } from '@/modules/finance/domain/chart-buckets';
import { formatMoney } from '@/core/domain/money';
import { Button, Txt } from './components';
import { useTheme } from './theme';

export function FinanceChart({
  days,
  period,
}: {
  days: { localDate: string; amountMinor: string }[];
  period: Period;
}) {
  const { colors } = useTheme();
  const window = useWindowDimensions();
  const [selected, setSelected] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const buckets = useMemo(
    () =>
      chartBuckets(days, period).map((bucket) => ({
        ...bucket,
        label:
          bucket.mode === 'year'
            ? bucket.date.slice(0, 4)
            : bucket.mode === 'month'
              ? new Intl.DateTimeFormat('ru-RU', {
                  month: 'short',
                  year: 'numeric',
                  timeZone: 'UTC',
                }).format(new Date(`${bucket.date}T12:00:00Z`))
              : bucket.mode === 'week'
                ? `${formatDate(bucket.from)} - ${formatDate(bucket.to)}`
                : formatDate(bucket.date),
      })),
    [days, period],
  );
  const max = buckets.reduce((value, item) => (item.amount > value ? item.amount : value), 1n);
  const width = Math.max(Math.min(window.width - 76, 484), buckets.length * 16);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Txt kind="section">Динамика</Txt>
        <Pressable
          onPress={() => setTable(true)}
          accessibilityRole="button"
          accessibilityLabel="Показать данные графика таблицей"
          style={{ minHeight: 48, justifyContent: 'center' }}
        >
          <Txt kind="caption" color={colors.primary}>
            Данные
          </Txt>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Svg
          width={width}
          height={152}
          accessibilityRole="image"
          accessibilityLabel="Динамика операций за выбранный период. Числа доступны по кнопке Данные."
        >
          {buckets.map((item, index) => {
            const height =
              item.amount === 0n ? 0 : Math.max(2, Number((item.amount * 12000n) / max) / 100);
            const step = width / Math.max(1, buckets.length);
            return (
              <Rect
                key={item.date}
                x={index * step + 3}
                y={136 - height}
                width={Math.max(3, step - 6)}
                height={height}
                rx={3}
                fill={selected === item.date ? colors.success : colors.primary}
                onPress={() => setSelected(item.date)}
              />
            );
          })}
          <Rect x={0} y={138} width={width} height={1} fill={colors.border} />
        </Svg>
      </ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Txt kind="small" color={colors.textSecondary}>
          {formatDate(period.from)}
        </Txt>
        <Txt kind="small" color={colors.textSecondary}>
          {formatDate(period.to)}
        </Txt>
      </View>
      {selected && (
        <Txt kind="caption">
          {buckets.find((item) => item.date === selected)?.label}:{' '}
          {formatMoney(buckets.find((item) => item.date === selected)?.amount ?? 0n)}
        </Txt>
      )}
      <Modal
        visible={table}
        transparent
        animationType="slide"
        onRequestClose={() => setTable(false)}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim }}>
          <View
            style={{
              maxHeight: '85%',
              backgroundColor: colors.surfaceElevated,
              padding: 24,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              gap: 16,
            }}
          >
            <Txt kind="title">Данные графика</Txt>
            <FlatList
              data={buckets}
              keyExtractor={(item) => item.date}
              style={{ flexGrow: 0 }}
              renderItem={({ item }) => (
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    gap: 12,
                    paddingVertical: 12,
                  }}
                >
                  <Txt>{item.label}</Txt>
                  <Txt>{formatMoney(item.amount)}</Txt>
                </View>
              )}
            />
            <Button label="Закрыть" onPress={() => setTable(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}
