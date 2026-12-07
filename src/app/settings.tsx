import { Linking } from 'react-native';
import Constants from 'expo-constants';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useAction, useApplication } from '@/bootstrap/provider';
import type { ThemeMode } from '@/bootstrap/application';
import { notificationPermission } from '@/infrastructure/notifications/reminders';
import { Screen } from '@/ui/screen';
import { Button, Card, Segments, Txt } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export default function SettingsScreen() {
  const app = useApplication();
  const { colors } = useTheme();
  const { data: permission = false } = useQuery({
    queryKey: ['settings', 'notification-permission'],
    queryFn: () => notificationPermission(),
  });
  const query = useQuery({ queryKey: ['settings', 'theme'], queryFn: app.settings.theme });
  const changeTheme = useAction((mode: ThemeMode) => app.settings.setTheme(mode));
  return (
    <Screen title="Настройки" back>
      <Card>
        <Txt kind="section">Тема</Txt>
        <Segments
          value={query.data ?? 'system'}
          options={[
            { value: 'system', label: 'Системная' },
            { value: 'light', label: 'Светлая' },
            { value: 'dark', label: 'Тёмная' },
          ]}
          onChange={(value) => changeTheme.mutate(value)}
        />
      </Card>
      <Card>
        <Txt kind="section">Уведомления</Txt>
        <Txt color={colors.textSecondary}>
          {permission ? 'Разрешены' : 'Выключены в настройках устройства'}
        </Txt>
        <Button
          label="Настройки устройства"
          variant="secondary"
          onPress={() => {
            void Linking.openSettings();
          }}
        />
        <Button
          label="Привычки с напоминаниями"
          variant="ghost"
          onPress={() => router.push('/habits/all')}
        />
      </Card>
      <Card>
        <Txt kind="section">О данных</Txt>
        <Txt kind="caption" color={colors.textSecondary}>
          Данные хранятся на этом устройстве. После удаления приложения они могут быть потеряны.
        </Txt>
        <Txt kind="caption" color={colors.textSecondary}>
          KittyHelper · {Constants.expoConfig?.version ?? '1.0.0'}
        </Txt>
      </Card>
    </Screen>
  );
}
