import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { useNavigation, usePreventRemove, router } from 'expo-router';
import { useApplication } from '@/bootstrap/provider';

export function useCommandContext() {
  const { env } = useApplication();
  const [context] = useState(() => ({ commandId: env.id() }));
  return context;
}
export function useUnsavedChanges(dirty: boolean, saving: boolean, saved: boolean) {
  const navigation = useNavigation();
  usePreventRemove(dirty && !saving && !saved, ({ data }) => {
    Alert.alert('Выйти без сохранения?', 'Введённые изменения не сохранятся.', [
      { text: 'Остаться', style: 'cancel' },
      { text: 'Выйти', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  useEffect(() => {
    if (saved) {
      if (router.canGoBack()) router.back();
      else router.replace('/');
    }
  }, [saved]);
}
