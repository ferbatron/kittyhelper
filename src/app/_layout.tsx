import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect, useRef } from 'react';
import { useSession } from '@/state/session';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ApplicationProvider } from '@/bootstrap/provider';
import { useTheme } from '@/ui/theme';

export { ErrorBoundary } from 'expo-router';

function Navigation() {
  const { colors, dark } = useTheme();
  const pathname = usePathname();
  const lastModule = useRef<string | null>(null);
  useEffect(() => {
    const module = pathname.split('/')[1] ?? null;
    if ((module === 'finance' || module === 'habits') && module !== lastModule.current)
      useSession.getState().enter(module);
    lastModule.current = module;
  }, [pathname]);
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: 'slide_from_right',
        }}
      />
    </>
  );
}
export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ApplicationProvider>
          <Navigation />
        </ApplicationProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
