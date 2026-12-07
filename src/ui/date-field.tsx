import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { formatDate, localToday } from '@/core/domain/calendar';
import { useTheme } from './theme';
import { Button, Txt } from './components';
import { Icon } from './icons';

export function DateField({
  label,
  value,
  onChange,
  maximum,
  mode = 'date',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maximum?: string | undefined;
  mode?: 'date' | 'time';
}) {
  const { colors, dark } = useTheme();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(new Date());
  const asDate = (day: string) => {
    const [y = 2000, m = 1, d = 1] = day.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  };
  return (
    <View style={{ gap: 6 }}>
      <Txt kind="caption" color={colors.textSecondary}>
        {label}
      </Txt>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        onPress={() => {
          const date = mode === 'date' ? asDate(value) : new Date();
          if (mode === 'time') {
            date.setHours(Number(value.slice(0, 2)) || 0, Number(value.slice(3, 5)) || 0, 0);
          }
          setDraft(date);
          setOpen(true);
        }}
        style={{
          minHeight: 52,
          paddingHorizontal: 16,
          paddingVertical: 12,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.controlBorder,
          borderRadius: 16,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Txt>{mode === 'date' ? formatDate(value, true) : value}</Txt>
        <Icon name={mode === 'date' ? 'calendar' : 'bell'} size={20} color={colors.textSecondary} />
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <View
          style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', padding: 20 }}
        >
          <View
            style={{
              backgroundColor: colors.surfaceElevated,
              borderRadius: 28,
              padding: 20,
              gap: 16,
            }}
          >
            <Txt kind="section">{label}</Txt>
            <DateTimePicker
              value={draft}
              mode={mode}
              presentation="inline"
              themeVariant={dark ? 'dark' : 'light'}
              locale="ru_RU"
              is24Hour
              accentColor={colors.primary}
              {...(maximum ? { maximumDate: asDate(maximum) } : {})}
              onValueChange={(_, date) => setDraft(date)}
            />
            <Button
              label="Готово"
              onPress={() => {
                onChange(
                  mode === 'date'
                    ? localToday(draft)
                    : `${String(draft.getHours()).padStart(2, '0')}:${String(draft.getMinutes()).padStart(2, '0')}`,
                );
                setOpen(false);
              }}
            />
            <Button label="Отмена" variant="ghost" onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}
