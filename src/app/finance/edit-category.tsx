import { useEffect, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAction, useApplication } from '@/bootstrap/provider';
import { Screen } from '@/ui/screen';
import { Button, EmptyState, Input, Loading, Segments, Txt } from '@/ui/components';
import { AppearancePicker } from '@/ui/appearance-picker';
import { useCommandContext, useUnsavedChanges } from '@/ui/form-utils';
import { useSession } from '@/state/session';
import type { CategoryInput } from '@/modules/finance/application/contracts';

const schema = z.object({
  name: z.string().trim().min(1, 'Введите название').max(40, 'До 40 символов'),
  type: z.enum(['expense', 'income']),
  iconId: z.string(),
  colorId: z.string(),
});
type Values = z.infer<typeof schema>;
export default function CategoryEditor() {
  const { id, type, fromOperation } = useLocalSearchParams<{
    id?: string;
    type?: string;
    fromOperation?: string;
  }>();
  const app = useApplication();
  const context = useCommandContext();
  const [saved, setSaved] = useState(false);
  const initialized = useRef(false);
  const query = useQuery({
    queryKey: ['finance', 'categories'],
    queryFn: () => app.finance.categories(),
  });
  const item = query.data?.find((category) => category.id === id);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      type: type === 'income' ? 'income' : 'expense',
      iconId: 'shapes',
      colorId: 'purple',
    },
  });
  useEffect(() => {
    if (item && !initialized.current) {
      initialized.current = true;
      form.reset({ name: item.name, type: item.type, iconId: item.iconId, colorId: item.colorId });
    }
  }, [item, form]);
  const watched = useWatch({ control: form.control }) as Values;
  const mutation = useAction((input: CategoryInput) => app.finance.saveCategory(input, context));
  useUnsavedChanges(form.formState.isDirty, mutation.isPending, saved);
  const save = form.handleSubmit(async (values) => {
    try {
      const categoryId = await mutation.mutateAsync({
        ...values,
        ...(item ? { id: item.id, expectedRevision: item.revision } : {}),
      });
      if (fromOperation === 'yes') useSession.setState({ createdCategoryId: categoryId });
      setSaved(true);
    } catch {
      /* Mutation displays the typed error. */
    }
  });
  return (
    <Screen
      title={id ? 'Изменить категорию' : 'Новая категория'}
      back
      footer={
        <Button
          label="Сохранить"
          loading={mutation.isPending}
          onPress={() => {
            void save();
          }}
        />
      }
    >
      {id && query.isPending ? (
        <Loading />
      ) : id && !item ? (
        <EmptyState title="Категория не найдена" />
      ) : (
        <>
          {item && (item.usageCount > 0 || item.isFallback) ? (
            <Txt>{item.type === 'expense' ? 'Категория расходов' : 'Категория доходов'}</Txt>
          ) : (
            <Segments
              value={watched.type}
              options={[
                { value: 'expense', label: 'Расходы' },
                { value: 'income', label: 'Доходы' },
              ]}
              onChange={(value) => form.setValue('type', value, { shouldDirty: true })}
            />
          )}
          <Controller
            control={form.control}
            name="name"
            render={({ field, fieldState }) => (
              <Input
                label="Название"
                placeholder="Например, Кофе"
                value={field.value}
                onChangeText={field.onChange}
                error={fieldState.error?.message}
                maxLength={40}
              />
            )}
          />
          <AppearancePicker
            iconId={watched.iconId}
            colorId={watched.colorId}
            onIcon={(value) => form.setValue('iconId', value, { shouldDirty: true })}
            onColor={(value) => form.setValue('colorId', value, { shouldDirty: true })}
          />
        </>
      )}
    </Screen>
  );
}
