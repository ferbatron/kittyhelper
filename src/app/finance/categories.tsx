import { useState } from 'react';
import { Alert, FlatList, Modal, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useAction, useApplication } from '@/bootstrap/provider';
import type { Category } from '@/modules/finance/application/contracts';
import { Screen, Menu } from '@/ui/screen';
import { Button, CategoryBadge, EmptyState, Loading, Segments, Txt } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { Icon } from '@/ui/icons';

export default function CategoriesScreen() {
  const app = useApplication();
  const { colors } = useTheme();
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [replacement, setReplacement] = useState('');
  const query = useQuery({
    queryKey: ['finance', 'categories'],
    queryFn: () => app.finance.categories(),
  });
  const mutation = useAction((input: { category: Category; replacement: string | null }) =>
    app.finance.deleteCategory(input.category.id, input.replacement, input.category.revision, {
      commandId: app.env.id(),
    }),
  );
  const remove = (category: Category) => {
    if (category.usageCount) {
      setDeleting(category);
      setReplacement('');
    } else
      Alert.alert('Удалить категорию?', category.name, [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: () => mutation.mutate({ category, replacement: null }),
        },
      ]);
  };
  return (
    <Screen
      title="Категории"
      back
      scroll={false}
      footer={
        <Button
          label="Добавить категорию"
          icon="plus"
          onPress={() => router.push({ pathname: '/finance/edit-category', params: { type } })}
        />
      }
    >
      <FlatList
        data={(query.data ?? []).filter((item) => item.type === type)}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 20, gap: 8 }}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Segments
              value={type}
              options={[
                { value: 'expense', label: 'Расходы' },
                { value: 'income', label: 'Доходы' },
              ]}
              onChange={setType}
            />
          </View>
        }
        ListEmptyComponent={query.isPending ? <Loading /> : <EmptyState title="Нет категорий" />}
        renderItem={({ item }) => (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              padding: 12,
              borderRadius: 20,
              backgroundColor: colors.surface,
              gap: 12,
            }}
          >
            <CategoryBadge icon={item.iconId} colorId={item.colorId} />
            <Pressable
              style={{ flex: 1, minHeight: 48, justifyContent: 'center' }}
              accessibilityRole="button"
              onPress={() =>
                router.push({ pathname: '/finance/edit-category', params: { id: item.id } })
              }
            >
              <Txt>{item.name}</Txt>
            </Pressable>
            <Menu
              items={[
                {
                  label: 'Изменить',
                  icon: 'shapes',
                  onPress: () =>
                    router.push({ pathname: '/finance/edit-category', params: { id: item.id } }),
                },
                ...(!item.isFallback
                  ? [{ label: 'Удалить', icon: 'trash', danger: true, onPress: () => remove(item) }]
                  : []),
              ]}
            />
          </View>
        )}
      />
      <Modal
        visible={Boolean(deleting)}
        transparent
        animationType="slide"
        onRequestClose={() => setDeleting(null)}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim }}>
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
            <Txt kind="title">Перенести операции</Txt>
            <Txt kind="caption" color={colors.textSecondary}>
              Выберите замену для «{deleting?.name}». Связанных записей: {deleting?.usageCount}.
            </Txt>
            <FlatList
              style={{ flexGrow: 0 }}
              data={(query.data ?? []).filter(
                (item) => item.type === deleting?.type && item.id !== deleting?.id,
              )}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: replacement === item.id }}
                  onPress={() => setReplacement(item.id)}
                  style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}
                >
                  <CategoryBadge icon={item.iconId} colorId={item.colorId} />
                  <Txt style={{ flex: 1 }}>{item.name}</Txt>
                  {replacement === item.id && <Icon name="check" color={colors.primary} />}
                </Pressable>
              )}
            />
            <Button
              label="Перенести и удалить"
              variant="danger"
              disabled={!replacement}
              loading={mutation.isPending}
              onPress={() => {
                if (deleting)
                  void mutation
                    .mutateAsync({ category: deleting, replacement })
                    .then(() => setDeleting(null))
                    .catch(() => undefined);
              }}
            />
            <Button label="Отмена" variant="ghost" onPress={() => setDeleting(null)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
