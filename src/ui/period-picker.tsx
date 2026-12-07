import { useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { useApplication } from '@/bootstrap/provider';
import { currentPeriod, periodLabel } from '@/core/domain/calendar';
import { useSession } from '@/state/session';
import { Button, Chip, Txt } from './components';
import { DateField } from './date-field';
import { useTheme } from './theme';

export function PeriodPicker() {
  const { colors } = useTheme();
  const app = useApplication();
  const period = useSession((state) => state.period);
  const today = useSession((state) => state.today);
  const setPeriod = useSession((state) => state.setPeriod);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(period);
  return (
    <>
      <Chip
        label={periodLabel(period)}
        icon="calendar"
        onPress={() => {
          setDraft(period);
          setOpen(true);
        }}
      />
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim }}>
          <ScrollView
            style={{
              maxHeight: '90%',
              backgroundColor: colors.surfaceElevated,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
            }}
            contentContainerStyle={{ padding: 24, paddingBottom: 40, gap: 16 }}
          >
            <Txt kind="title">Период</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(
                [
                  ['day', 'Сегодня'],
                  ['week', 'Неделя'],
                  ['month', 'Месяц'],
                  ['year', 'Год'],
                ] as const
              ).map(([kind, label]) => (
                <Chip
                  key={kind}
                  label={label}
                  onPress={() => setDraft(currentPeriod(kind, today))}
                />
              ))}
              <Chip
                label="Всё время"
                onPress={() => {
                  void app.finance
                    .firstOperationDate()
                    .then((first) => setDraft({ from: first ?? today, to: today }));
                }}
              />
            </View>
            <DateField
              label="С"
              value={draft.from}
              maximum={today}
              onChange={(from) => setDraft((value) => ({ ...value, from }))}
            />
            <DateField
              label="По"
              value={draft.to}
              maximum={today}
              onChange={(to) => setDraft((value) => ({ ...value, to }))}
            />
            {draft.from > draft.to && (
              <Txt color={colors.danger}>Начало должно быть раньше окончания</Txt>
            )}
            <Button
              label="Применить"
              disabled={draft.from > draft.to}
              onPress={() => {
                setPeriod(draft);
                setOpen(false);
              }}
            />
            <Button label="Отмена" variant="ghost" onPress={() => setOpen(false)} />
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}
