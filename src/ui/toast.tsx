import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Txt } from './components';
import { useTheme } from './theme';

type Toast = { message: string; action?: { label: string; run(): void }; id: number };
const ToastContext = createContext<(message: string, action?: Toast['action']) => void>(
  () => undefined,
);
export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const [toast, setToast] = useState<Toast | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timeout);
  }, [toast]);
  return (
    <ToastContext.Provider
      value={(message, action) =>
        setToast({ message, ...(action ? { action } : {}), id: Date.now() })
      }
    >
      {children}
      {toast && (
        <View
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            bottom: 112,
            left: 20,
            right: 20,
            borderRadius: 18,
            padding: 16,
            backgroundColor: colors.surfaceElevated,
            borderWidth: 1,
            borderColor: colors.border,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <Txt style={{ flex: 1 }}>{toast.message}</Txt>
          {toast.action && (
            <Pressable
              style={{ minHeight: 48, justifyContent: 'center' }}
              accessibilityRole="button"
              onPress={() => {
                toast.action!.run();
                setToast(null);
              }}
            >
              <Txt color={colors.primary} style={{ fontWeight: '600' }}>
                {toast.action.label}
              </Txt>
            </Pressable>
          )}
        </View>
      )}
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);
