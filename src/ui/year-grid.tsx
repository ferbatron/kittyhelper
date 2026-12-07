import { Fragment as ViewKey } from 'react';
import { ScrollView, View } from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import { weekday } from '@/core/domain/calendar';
import { useTheme } from './theme';
import { Txt } from './components';

export type YearDay = { date: string; planned: number; completed: number };
export function YearGrid({
  days,
  today,
  onSelect,
}: {
  days: YearDay[];
  today: string;
  onSelect: (date: string) => void;
}) {
  const { colors } = useTheme();
  const offset = days[0] ? weekday(days[0].date) : 0;
  const width = Math.ceil((days.length + offset) / 7) * 15;
  return (
    <View style={{ gap: 12 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="image"
        accessibilityLabel="Календарь выполнения за год. Для выбора даты также доступен календарь ниже."
      >
        <Svg width={width} height={128}>
          {days.map((day, index) => {
            const x = Math.floor((index + offset) / 7) * 15;
            const y = 22 + ((index + offset) % 7) * 15;
            const future = day.date > today;
            const done = day.planned > 0 && day.completed === day.planned;
            const partial = day.completed > 0 && !done;
            const missed = day.planned > 0 && day.completed === 0 && day.date < today;
            const fill = done
              ? colors.primary
              : partial
                ? colors.primarySoft
                : missed
                  ? colors.dangerSoft
                  : future && day.planned
                    ? 'transparent'
                    : colors.surfaceSecondary;
            return (
              <ViewKey key={day.date}>
                <Rect
                  x={x}
                  y={y}
                  width={12}
                  height={12}
                  rx={3}
                  fill={fill}
                  stroke={
                    day.date === today
                      ? colors.primary
                      : future && day.planned
                        ? colors.controlBorder
                        : 'transparent'
                  }
                  strokeWidth={day.date === today ? 2 : 1}
                  onPress={() => onSelect(day.date)}
                />
                {(done || partial || (day.date === today && day.planned > 0)) && (
                  <Circle
                    cx={x + 6}
                    cy={y + 6}
                    r={1.5}
                    fill={done ? colors.onPrimary : colors.primary}
                    pointerEvents="none"
                  />
                )}
                {missed && (
                  <Line
                    x1={x + 3}
                    y1={y + 6}
                    x2={x + 9}
                    y2={y + 6}
                    stroke={colors.danger}
                    pointerEvents="none"
                  />
                )}
                {day.date.endsWith('-01') && (
                  <SvgText x={x} y={12} fill={colors.textSecondary} fontSize={10}>
                    {new Intl.DateTimeFormat('ru-RU', { month: 'short', timeZone: 'UTC' })
                      .format(new Date(`${day.date}T12:00:00Z`))
                      .replace('.', '')}
                  </SvgText>
                )}
              </ViewKey>
            );
          })}
        </Svg>
      </ScrollView>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {[
          { label: 'Нет плана', color: colors.surfaceSecondary },
          { label: 'Пропуск', color: colors.dangerSoft },
          { label: 'Частично', color: colors.primarySoft },
          { label: 'Готово', color: colors.primary },
        ].map((item) => (
          <View key={item.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: item.color }} />
            <Txt kind="small" color={colors.textSecondary}>
              {item.label}
            </Txt>
          </View>
        ))}
      </View>
    </View>
  );
}
