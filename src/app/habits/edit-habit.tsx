import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Pressable, Switch, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAction, useApplication } from '@/bootstrap/provider';
import { reminderSlots, type ReminderConfig } from '@/modules/habits/domain/habits';
import type { HabitInput } from '@/modules/habits/application/contracts';
import { weekdayLabels } from '@/modules/habits/presentation/shared';
import { notificationPermission } from '@/infrastructure/notifications/reminders';
import { Screen } from '@/ui/screen';
import { Button, Card, EmptyState, Input, Loading, Segments, Txt } from '@/ui/components';
import { AppearancePicker } from '@/ui/appearance-picker';
import { DateField } from '@/ui/date-field';
import { useCommandContext, useUnsavedChanges } from '@/ui/form-utils';
import { useTheme } from '@/ui/theme';
import { useToast } from '@/ui/toast';

const schema = z.object({
  name: z.string().trim().min(1, 'Введите название').max(60, 'До 60 символов'),
  iconId: z.string(),
  colorId: z.string(),
  weekdaysMask: z.number().int().min(1, 'Выберите хотя бы один день').max(127),
  reminder: z.custom<ReminderConfig>((value) => {
    try {
      reminderSlots(value as ReminderConfig);
      return true;
    } catch {
      return false;
    }
  }, 'Проверьте напоминания'),
});
type Values = z.infer<typeof schema>;
export default function HabitEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const app = useApplication();
  const { colors } = useTheme();
  const context = useCommandContext();
  const toast = useToast();
  const query = useQuery({
    queryKey: ['habits', 'detail', id],
    queryFn: () => app.habits.get(id!),
    enabled: Boolean(id),
  });
  const initialized = useRef(false);
  const [saved, setSaved] = useState(false);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      iconId: 'sparkles',
      colorId: 'purple',
      weekdaysMask: 127,
      reminder: { enabled: false },
    },
  });
  useEffect(() => {
    if (query.data && !initialized.current) {
      initialized.current = true;
      const habit = query.data;
      form.reset({
        name: habit.name,
        iconId: habit.iconId,
        colorId: habit.colorId,
        weekdaysMask: habit.schedules.at(-1)!.weekdaysMask,
        reminder: habit.reminder,
      });
    }
  }, [query.data, form]);
  const watched = useWatch({ control: form.control }) as Values;
  const mutation = useAction((input: HabitInput) => app.habits.save(input, context), true);
  useUnsavedChanges(form.formState.isDirty, mutation.isPending, saved);
  const reminder = watched.reminder;
  const mask = watched.weekdaysMask;
  const updateReminder = (value: ReminderConfig) =>
    form.setValue('reminder', value, { shouldDirty: true });
  const save = form.handleSubmit(async (values) => {
    try {
      const habitId = await mutation.mutateAsync({
        ...values,
        ...(id ? { id, expectedRevision: query.data!.revision } : {}),
      });
      const habit = await app.habits.get(habitId);
      toast(
        habit.reminder.enabled && habit.reminderStatus !== 'active'
          ? 'Сохранено · напоминания не включены'
          : 'Привычка сохранена',
      );
      setSaved(true);
    } catch {
      /* Typed errors are presented by useAction. */
    }
  });
  return (
    <Screen
      title={id ? 'Изменить привычку' : 'Новая привычка'}
      back
      footer={
        <Button
          label="Сохранить"
          testID="save-habit"
          loading={mutation.isPending}
          onPress={() => {
            void save();
          }}
        />
      }
    >
      {id && query.isPending ? (
        <Loading />
      ) : query.error ? (
        <EmptyState title="Привычка не найдена" />
      ) : (
        <>
          <Controller
            control={form.control}
            name="name"
            render={({ field, fieldState }) => (
              <Input
                label="Название"
                testID="habit-name"
                placeholder="Читать 15 минут"
                maxLength={60}
                value={field.value}
                onChangeText={field.onChange}
                error={fieldState.error?.message}
              />
            )}
          />
          <AppearancePicker
            iconId={watched.iconId}
            colorId={watched.colorId}
            onIcon={(value) => form.setValue('iconId', value, { shouldDirty: true })}
            onColor={(value) => form.setValue('colorId', value, { shouldDirty: true })}
          />
          <View style={{ gap: 8 }}>
            <Txt kind="caption" color={colors.textSecondary}>
              Дни выполнения
            </Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {weekdayLabels.map((label, index) => (
                <Pressable
                  key={label}
                  accessibilityRole="checkbox"
                  accessibilityLabel={label}
                  accessibilityState={{ checked: Boolean(mask & (1 << index)) }}
                  onPress={() =>
                    form.setValue('weekdaysMask', mask ^ (1 << index), {
                      shouldDirty: true,
                      shouldValidate: true,
                    })
                  }
                  style={{
                    width: 44,
                    minHeight: 48,
                    borderRadius: 16,
                    backgroundColor: mask & (1 << index) ? colors.primary : colors.surface,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Txt
                    kind="caption"
                    color={mask & (1 << index) ? colors.onPrimary : colors.textSecondary}
                  >
                    {label}
                  </Txt>
                </Pressable>
              ))}
            </View>
            {form.formState.errors.weekdaysMask && (
              <Txt color={colors.danger} kind="caption">
                {form.formState.errors.weekdaysMask.message}
              </Txt>
            )}
          </View>
          <Card>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <Txt kind="section" style={{ flex: 1 }}>
                Напоминания
              </Txt>
              <Switch
                accessibilityLabel="Включить напоминания"
                value={reminder.enabled}
                trackColor={{ false: colors.controlBorder, true: colors.primary }}
                onValueChange={(enabled) => {
                  if (!enabled) {
                    updateReminder({ enabled: false });
                    return;
                  }
                  Alert.alert('Напоминания', 'Напомним о привычке в выбранное время.', [
                    { text: 'Не сейчас', style: 'cancel' },
                    {
                      text: 'Включить',
                      onPress: () => {
                        void notificationPermission(true).then(() =>
                          updateReminder({ enabled: true, mode: 'times', times: ['09:00'] }),
                        );
                      },
                    },
                  ]);
                }}
              />
            </View>
            {reminder.enabled && (
              <>
                <Segments
                  value={reminder.mode}
                  options={[
                    { value: 'times', label: 'По времени' },
                    { value: 'interval', label: 'По интервалу' },
                  ]}
                  onChange={(mode) =>
                    updateReminder(
                      mode === 'times'
                        ? { enabled: true, mode: 'times', times: ['09:00'] }
                        : { enabled: true, mode: 'interval', from: '09:00', to: '21:00', hours: 4 },
                    )
                  }
                />
                {reminder.mode === 'times' ? (
                  <>
                    {reminder.times.map((time, index) => (
                      <View key={index} style={{ gap: 4 }}>
                        <DateField
                          label={`Время ${index + 1}`}
                          mode="time"
                          value={time}
                          onChange={(value) =>
                            updateReminder({
                              ...reminder,
                              times: reminder.times.map((item, i) => (i === index ? value : item)),
                            })
                          }
                        />
                        {reminder.times.length > 1 && (
                          <Button
                            label="Убрать время"
                            variant="ghost"
                            onPress={() =>
                              updateReminder({
                                ...reminder,
                                times: reminder.times.filter((_, i) => i !== index),
                              })
                            }
                          />
                        )}
                      </View>
                    ))}
                    {reminder.times.length < 3 && (
                      <Button
                        label="Добавить время"
                        variant="secondary"
                        onPress={() =>
                          updateReminder({ ...reminder, times: [...reminder.times, '18:00'] })
                        }
                      />
                    )}
                  </>
                ) : (
                  <>
                    <DateField
                      label="С"
                      mode="time"
                      value={reminder.from}
                      onChange={(from) => updateReminder({ ...reminder, from })}
                    />
                    <DateField
                      label="До"
                      mode="time"
                      value={reminder.to}
                      onChange={(to) => updateReminder({ ...reminder, to })}
                    />
                    <Input
                      label="Каждые N часов · от 1 до 12"
                      keyboardType="number-pad"
                      value={String(reminder.hours)}
                      onChangeText={(value) =>
                        updateReminder({ ...reminder, hours: Number(value) })
                      }
                    />
                  </>
                )}
                <Txt kind="caption" color={colors.textSecondary}>
                  Напоминания приходят и после выполнения.
                </Txt>
                {query.data?.reminderStatus === 'denied' && (
                  <Button
                    label="Настройки устройства"
                    variant="ghost"
                    onPress={() => {
                      void Linking.openSettings();
                    }}
                  />
                )}
                {form.formState.errors.reminder && (
                  <Txt color={colors.danger} kind="caption">
                    {form.formState.errors.reminder.message}
                  </Txt>
                )}
              </>
            )}
          </Card>
        </>
      )}
    </Screen>
  );
}
