import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, usePathname } from 'expo-router';
import { Image } from 'expo-image';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { BottomSheetBackdrop, BottomSheetModal, BottomSheetView } from '@gorhom/bottom-sheet';
import { useTheme } from './theme';
import { Button, IconButton, Txt } from './components';
import { Icon } from './icons';
import { useSession } from '@/state/session';

const consumedScenes = new Set<number>();

function MascotEntrance({ module }: { module: 'finance' | 'habits' }) {
  const scene = useSession((state) => state.scene);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);
  const height = useSharedValue(0);
  const opacity = useSharedValue(0);
  useEffect(() => {
    if (!scene || scene.module !== module || consumedScenes.has(scene.token)) return;
    let mounted = true;
    let timeout: ReturnType<typeof setTimeout>;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!mounted || consumedScenes.has(scene.token)) return;
      consumedScenes.add(scene.token);
      setReduced(reduce);
      setVisible(true);
      height.value = 104;
      opacity.value = reduce ? 1 : withTiming(1, { duration: 180 });
      timeout = setTimeout(() => {
        opacity.value = reduce ? 0 : withTiming(0, { duration: 180 });
        height.value = reduce ? 0 : withTiming(0, { duration: 180 });
      }, 1820);
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        setVisible(false);
        height.value = 0;
        opacity.value = 0;
      }
    });
    return () => {
      mounted = false;
      clearTimeout(timeout);
      sub.remove();
      height.value = 0;
      opacity.value = 0;
    };
  }, [scene, module, height, opacity]);
  const animated = useAnimatedStyle(() => ({ height: height.value, opacity: opacity.value }));
  if (!visible) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ overflow: 'hidden', alignItems: 'center' }, animated]}
    >
      <Image
        source={require('../../assets/mascot-peek.webp')}
        contentFit="contain"
        style={{ width: 168, height: 112, marginTop: reduced ? -4 : 0 }}
      />
    </Animated.View>
  );
}

export function Screen({
  title,
  children,
  back = false,
  module,
  scroll = true,
  footer,
  actions,
  floating,
}: {
  title: string;
  children: ReactNode;
  back?: boolean;
  module?: 'finance' | 'habits';
  scroll?: boolean;
  footer?: ReactNode;
  actions?: ReactNode;
  floating?: ReactNode;
}) {
  const { colors } = useTheme();
  const content = (
    <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', flex: 1 }}>
      <View
        style={{
          paddingHorizontal: 16,
          paddingVertical: 8,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <IconButton
          icon={back ? 'arrow-left' : module ? 'grid' : 'sparkles'}
          label={back ? 'Назад' : 'Все приложения'}
          onPress={() => {
            if (back && router.canGoBack()) router.back();
            else router.replace('/');
          }}
        />
        <Txt kind="section" style={{ flex: 1, textAlign: 'center' }}>
          {title}
        </Txt>
        <View style={{ minWidth: 48 }}>{actions}</View>
      </View>
      {module && <MascotEntrance module={module} />}
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 20, gap: 24, paddingBottom: 32 }}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        children
      )}
      {footer && (
        <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8 }}>{footer}</View>
      )}
      {floating}
    </View>
  );
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {content}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function MiniAppTabs({ module }: { module: 'finance' | 'habits' }) {
  const { colors } = useTheme();
  const pathname = usePathname();
  const items =
    module === 'finance'
      ? [
          { route: '/finance', label: 'Обзор', icon: 'house' },
          { route: '/finance/operations', label: 'Операции', icon: 'list' },
          { route: '/finance/statistics', label: 'Статистика', icon: 'chart' },
        ]
      : [
          { route: '/habits', label: 'Сегодня', icon: 'habits' },
          { route: '/habits/statistics', label: 'Статистика', icon: 'chart' },
        ];
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: 24,
        flexDirection: 'row',
        padding: 6,
      }}
    >
      {items.map((item) => {
        const selected = pathname.replace(/\/$/, '') === item.route;
        return (
          <Pressable
            key={item.route}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => router.replace(item.route as '/finance')}
            style={{
              flex: 1,
              minHeight: 56,
              padding: 6,
              gap: 4,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 18,
              backgroundColor: selected ? colors.primarySoft : 'transparent',
            }}
          >
            <Icon
              name={item.icon}
              size={22}
              color={selected ? colors.primary : colors.textSecondary}
            />
            <Txt
              kind="small"
              color={selected ? colors.primary : colors.textSecondary}
              style={{ textAlign: 'center' }}
            >
              {item.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function AddButton({ onPress, label }: { onPress: () => void; label: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="add-button"
      onPress={onPress}
      style={({ pressed }) => ({
        position: 'absolute',
        bottom: 88,
        right: 24,
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.75 : 1,
        boxShadow: '0 4px 10px rgba(48,32,79,0.14)',
      })}
    >
      <Icon name="plus" color={colors.onPrimary} />
    </Pressable>
  );
}

export function Menu({
  items,
}: {
  items: { label: string; icon: string; onPress: () => void; danger?: boolean }[];
}) {
  const sheet = useRef<BottomSheetModal>(null);
  const { colors } = useTheme();
  return (
    <>
      <IconButton icon="more" label="Действия" onPress={() => sheet.current?.present()} />
      <BottomSheetModal
        ref={sheet}
        enableDynamicSizing
        backdropComponent={(props) => (
          <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} />
        )}
        backgroundStyle={{ backgroundColor: colors.surfaceElevated }}
        handleIndicatorStyle={{ backgroundColor: colors.controlBorder }}
      >
        <BottomSheetView style={{ padding: 20, gap: 8, paddingBottom: 40 }}>
          {items.map((item) => (
            <Button
              key={item.label}
              label={item.label}
              icon={item.icon}
              variant={item.danger ? 'danger' : 'ghost'}
              onPress={() => {
                sheet.current?.dismiss();
                item.onPress();
              }}
            />
          ))}
        </BottomSheetView>
      </BottomSheetModal>
    </>
  );
}
