import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, Text, View } from 'react-native';
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { initializeApplication, type Application } from './application';
import { errorMessage } from '@/core/domain/errors';
import { ThemeProvider } from '@/ui/theme';
import { WorkbookHost } from '@/infrastructure/files/WorkbookHost';
import { ToastProvider } from '@/ui/toast';
import { useSession } from '@/state/session';
import { ApplicationContext, useApplication } from './context';
export { useApplication } from './context';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { networkMode: 'always', staleTime: Infinity, retry: 1 },
    mutations: { networkMode: 'always', retry: false },
  },
});

export function ApplicationProvider({ children }: { children: ReactNode }) {
  const [application, setApplication] = useState<Application | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let mounted = true;
    void initializeApplication()
      .then((app) => {
        if (mounted) setApplication(app);
      })
      .catch((reason: unknown) => {
        if (mounted) setError(errorMessage(reason));
      });
    return () => {
      mounted = false;
    };
  }, [attempt]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const scheduleMidnight = () => {
      const now = new Date();
      const next = new Date(now);
      next.setDate(next.getDate() + 1);
      next.setHours(0, 0, 0, 0);
      timer = setTimeout(
        () => {
          useSession.getState().refreshToday();
          void queryClient.invalidateQueries();
          scheduleMidnight();
        },
        next.getTime() - now.getTime() + 50,
      );
    };
    scheduleMidnight();
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!application) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        useSession.getState().refreshToday();
        void application.reminders
          .refresh()
          .then(() => queryClient.invalidateQueries())
          .catch(() => undefined);
      }
    });
    const openNotification = (response: Notifications.NotificationResponse) => {
      const id = response.notification.request.content.data?.habitId;
      if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(id)) return;
      router.push({ pathname: '/habits/habit', params: { id } });
    };
    const notification = Notifications.addNotificationResponseReceivedListener(openNotification);
    const last = Notifications.getLastNotificationResponse();
    if (last) {
      openNotification(last);
      Notifications.clearLastNotificationResponse();
    }
    return () => {
      sub.remove();
      notification.remove();
    };
  }, [application]);
  if (!application)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: '#F4F2FA',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 32,
          gap: 20,
        }}
      >
        {error ? (
          <>
            <Text style={{ textAlign: 'center', fontSize: 16 }}>{error}</Text>
            <Pressable
              onPress={() => {
                setError(null);
                setAttempt((value) => value + 1);
              }}
            >
              <Text style={{ color: '#6650D8', fontSize: 16 }}>Повторить</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color="#6650D8" />
        )}
      </View>
    );
  return (
    <ApplicationContext.Provider value={application}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <BottomSheetModalProvider>
            <ToastProvider>
              {children}
              <WorkbookHost />
            </ToastProvider>
          </BottomSheetModalProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ApplicationContext.Provider>
  );
}

export function useAction<T, R>(work: (input: T) => Promise<R>, reminders = false) {
  const app = useApplication();
  const cache = useQueryClient();
  return useMutation({
    mutationFn: work,
    onSuccess: async () => {
      if (reminders) await app.reminders.run();
      await cache.invalidateQueries();
    },
    onError: (error) => {
      Alert.alert('Не получилось', errorMessage(error));
    },
  });
}
