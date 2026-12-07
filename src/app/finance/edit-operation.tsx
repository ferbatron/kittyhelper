import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAction, useApplication } from '@/bootstrap/provider';
import { AppError } from '@/core/domain/errors';
import { isLocalDate } from '@/core/domain/calendar';
import { moneyInput, parseMoney } from '@/core/domain/money';
import { useSession } from '@/state/session';
import { Screen } from '@/ui/screen';
import { Button, Input, Loading, Segments, Select, Txt, EmptyState } from '@/ui/components';
import { DateField } from '@/ui/date-field';
import { useCommandContext, useUnsavedChanges } from '@/ui/form-utils';
import { useToast } from '@/ui/toast';
import type { OperationInput } from '@/modules/finance/application/contracts';

const schema = z.object({
  type: z.enum(['expense', 'income']),
  amount: z.string().refine((value) => {
    try {
      parseMoney(value);
      return true;
    } catch {
      return false;
    }
  }, 'Введите сумму от 0,01 ₽ с точностью до копейки'),
  categoryId: z.string().min(1, 'Выберите категорию'),
  localDate: z.string().refine(isLocalDate, 'Проверьте дату'),
  localTime: z.string().nullable(),
  note: z.string().max(250, 'До 250 символов'),
});
type FormValues = z.infer<typeof schema>;

export default function EditOperationScreen() {
  const params = useLocalSearchParams<{ id?: string; type?: string; categoryId?: string }>();
  const app = useApplication();
  const context = useCommandContext();
  const toast = useToast();
  const [saved, setSaved] = useState(false);
  const initialized = useRef(false);
  const now = app.env.now();
  const query = useQuery({
    queryKey: ['finance', 'operation', params.id],
    queryFn: () => app.finance.operation(params.id!),
    enabled: Boolean(params.id),
  });
  const categories = useQuery({
    queryKey: ['finance', 'categories'],
    queryFn: () => app.finance.categories(),
  });
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: params.type === 'income' ? 'income' : 'expense',
      amount: '',
      categoryId: params.categoryId ?? '',
      localDate: now.today,
      localTime: now.time,
      note: '',
    },
  });
  const watched = useWatch({ control: form.control }) as FormValues;
  const type = watched.type;
  const createdCategory = useSession((state) => state.createdCategoryId);
  useEffect(() => {
    if (query.data && !initialized.current) {
      initialized.current = true;
      const item = query.data;
      form.reset({
        type: item.type,
        amount: moneyInput(item.amountMinor),
        categoryId: item.categoryId,
        localDate: item.localDate,
        localTime: item.localTime,
        note: item.note ?? '',
      });
    }
  }, [query.data, form]);
  useEffect(() => {
    if (
      createdCategory &&
      categories.data?.some((item) => item.id === createdCategory && item.type === type)
    ) {
      form.setValue('categoryId', createdCategory, { shouldDirty: true });
      useSession.setState({ createdCategoryId: null });
    }
  }, [createdCategory, categories.data, type, form]);
  const mutation = useAction((input: OperationInput) => app.finance.saveOperation(input, context));
  useUnsavedChanges(form.formState.isDirty, mutation.isPending, saved);
  const submit = form.handleSubmit(async (values) => {
    try {
      await mutation.mutateAsync({
        ...(params.id ? { id: params.id, expectedRevision: query.data!.revision } : {}),
        type: values.type,
        amountMinor: parseMoney(values.amount),
        categoryId: values.categoryId,
        localDate: values.localDate,
        localTime: values.localTime,
        note: values.note.trim() || null,
      });
      const period = useSession.getState().period;
      if (values.localDate < period.from || values.localDate > period.to)
        toast('Сохранено · вне выбранного периода', {
          label: 'Показать',
          run: () => {
            useSession
              .getState()
              .setPeriod({ from: `${values.localDate.slice(0, 7)}-01`, to: values.localDate });
            router.push('/finance/operations');
          },
        });
      else toast('Операция сохранена');
      setSaved(true);
    } catch (error) {
      if (error instanceof AppError && error.field === 'amount')
        form.setError('amount', { message: error.message });
    }
  });
  if (params.id && query.isPending)
    return (
      <Screen title="Операция" back>
        <Loading />
      </Screen>
    );
  if (query.error)
    return (
      <Screen title="Операция" back>
        <EmptyState title="Операция не найдена" />
      </Screen>
    );
  return (
    <Screen
      title={params.id ? 'Изменить операцию' : 'Новая операция'}
      back
      footer={
        <Button
          label="Сохранить"
          testID="save-operation"
          loading={mutation.isPending}
          onPress={() => {
            void submit();
          }}
        />
      }
    >
      <Segments
        value={type}
        options={[
          { value: 'expense', label: 'Расход' },
          { value: 'income', label: 'Доход' },
        ]}
        onChange={(value) => {
          form.setValue('type', value, { shouldDirty: true });
          form.setValue('categoryId', '', { shouldDirty: true });
        }}
      />
      <Controller
        control={form.control}
        name="amount"
        render={({ field, fieldState }) => (
          <Input
            label="Сумма, ₽"
            testID="operation-amount"
            placeholder="0"
            keyboardType="decimal-pad"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            style={{ fontSize: 32, lineHeight: 40, fontWeight: '600' }}
          />
        )}
      />
      <Controller
        control={form.control}
        name="categoryId"
        render={({ field, fieldState }) => (
          <View style={{ gap: 6 }}>
            <Select
              label="Категория"
              value={field.value}
              options={[
                ...(categories.data ?? [])
                  .filter((item) => item.type === type)
                  .map((item) => ({ value: item.id, label: item.name, icon: item.iconId })),
                { value: '__new__', label: 'Создать категорию', icon: 'plus' },
              ]}
              onChange={(value) => {
                if (value === '__new__')
                  router.push({
                    pathname: '/finance/edit-category',
                    params: { type, fromOperation: 'yes' },
                  });
                else field.onChange(value);
              }}
            />
            {fieldState.error && (
              <Txt color="#B53652" kind="caption">
                {fieldState.error.message}
              </Txt>
            )}
          </View>
        )}
      />
      <DateField
        label="Дата"
        value={watched.localDate}
        maximum={now.today}
        onChange={(value) => form.setValue('localDate', value, { shouldDirty: true })}
      />
      {watched.localTime !== null ? (
        <>
          <DateField
            label="Время"
            mode="time"
            value={watched.localTime!.slice(0, 5)}
            onChange={(value) => form.setValue('localTime', `${value}:00`, { shouldDirty: true })}
          />
          <Button
            label="Без времени"
            variant="ghost"
            onPress={() => form.setValue('localTime', null, { shouldDirty: true })}
          />
        </>
      ) : (
        <Button
          label="Указать время"
          variant="secondary"
          onPress={() => form.setValue('localTime', now.time, { shouldDirty: true })}
        />
      )}
      <Controller
        control={form.control}
        name="note"
        render={({ field, fieldState }) => (
          <Input
            label="Заметка · необязательно"
            placeholder="На что потратили?"
            value={field.value}
            onChangeText={field.onChange}
            error={fieldState.error?.message}
            maxLength={250}
            multiline
          />
        )}
      />
    </Screen>
  );
}
