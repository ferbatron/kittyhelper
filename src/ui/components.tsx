import { forwardRef, useCallback, useRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextProps,
  type TextInputProps,
  type ViewStyle,
  type StyleProp,
} from 'react-native';
import { BottomSheetBackdrop, BottomSheetFlatList, BottomSheetModal } from '@gorhom/bottom-sheet';
import { useTheme } from './theme';
import { Icon } from './icons';

export function Txt({
  kind = 'body',
  color,
  style,
  ...props
}: TextProps & {
  kind?: 'body' | 'title' | 'section' | 'caption' | 'small' | 'amount';
  color?: string | undefined;
}) {
  const { colors } = useTheme();
  return (
    <Text {...props} style={[{ color: color ?? colors.textPrimary }, typography[kind], style]} />
  );
}
const typography = StyleSheet.create({
  body: { fontSize: 16, lineHeight: 24 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  section: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  caption: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 12, lineHeight: 16 },
  amount: { fontSize: 32, lineHeight: 40, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
export const spacing = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  gap: { gap: 16 },
  section: { gap: 12 },
  flex: { flex: 1 },
});

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors, dark } = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderRadius: 24,
          padding: 18,
          gap: 12,
          borderWidth: dark ? 1 : 0,
          borderColor: colors.border,
        },
        !dark && { boxShadow: '0 4px 16px rgba(48,32,79,0.06)' },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading,
  disabled,
  testID,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  icon?: string;
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const foreground =
    variant === 'primary'
      ? colors.onPrimary
      : variant === 'danger'
        ? colors.danger
        : colors.primary;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 52,
        borderRadius: 16,
        paddingHorizontal: 18,
        paddingVertical: 12,
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.45 : pressed ? 0.78 : 1,
        backgroundColor:
          variant === 'primary'
            ? colors.primary
            : variant === 'secondary'
              ? colors.primarySoft
              : variant === 'danger'
                ? colors.dangerSoft
                : 'transparent',
      })}
    >
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : icon ? (
        <Icon name={icon} color={foreground} size={20} />
      ) : null}
      <Txt style={{ fontWeight: '600', textAlign: 'center' }} color={foreground}>
        {label}
      </Txt>
    </Pressable>
  );
}
export function IconButton({
  icon,
  label,
  onPress,
  color,
  disabled = false,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surface,
        opacity: disabled ? 0.35 : pressed ? 0.65 : 1,
      })}
    >
      <Icon name={icon} color={color} />
    </Pressable>
  );
}
export function Chip({
  label,
  onPress,
  selected = false,
  icon,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  icon?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={{
        minHeight: 48,
        paddingHorizontal: 14,
        borderRadius: 24,
        backgroundColor: selected ? colors.primarySoft : colors.surface,
        flexDirection: 'row',
        gap: 6,
        alignItems: 'center',
      }}
    >
      {icon && (
        <Icon name={icon} color={selected ? colors.primary : colors.textSecondary} size={18} />
      )}
      <Txt kind="caption" color={selected ? colors.primary : colors.textSecondary}>
        {label}
      </Txt>
    </Pressable>
  );
}
export function Segments<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        backgroundColor: colors.surfaceSecondary,
        padding: 4,
        borderRadius: 20,
        flexDirection: 'row',
        gap: 4,
      }}
    >
      {options.map((option) => (
        <Pressable
          key={option.value}
          onPress={() => onChange(option.value)}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === option.value }}
          style={{
            flex: 1,
            minHeight: 48,
            borderRadius: 16,
            padding: 8,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: value === option.value ? colors.surface : 'transparent',
          }}
        >
          <Txt
            kind="caption"
            color={value === option.value ? colors.primary : colors.textSecondary}
            style={{ fontWeight: '600', textAlign: 'center' }}
          >
            {option.label}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}
export const Input = forwardRef<
  React.ElementRef<typeof TextInput>,
  TextInputProps & { label: string; error?: string | undefined }
>(function Input({ label, error, style, ...props }, ref) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Txt kind="caption" color={colors.textSecondary}>
        {label}
      </Txt>
      <TextInput
        {...props}
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={colors.textSecondary}
        selectionColor={colors.primary}
        style={[
          {
            minHeight: 52,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: error ? colors.danger : colors.controlBorder,
            paddingHorizontal: 16,
            paddingVertical: 12,
            color: colors.textPrimary,
            backgroundColor: colors.surface,
            fontSize: 16,
          },
          style,
        ]}
      />
      {error && (
        <Txt kind="caption" accessibilityLiveRegion="polite" color={colors.danger}>
          {error}
        </Txt>
      )}
    </View>
  );
});
export function EmptyState({
  title,
  detail,
  action,
  secondary,
}: {
  title: string;
  detail?: string;
  action?: { label: string; onPress: () => void };
  secondary?: { label: string; onPress: () => void };
}) {
  const { colors } = useTheme();
  return (
    <Card style={{ alignItems: 'center', paddingVertical: 32 }}>
      <View
        style={{
          width: 56,
          height: 56,
          borderRadius: 20,
          backgroundColor: colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="sparkles" color={colors.primary} />
      </View>
      <Txt kind="section" style={{ textAlign: 'center' }}>
        {title}
      </Txt>
      {detail && (
        <Txt kind="caption" color={colors.textSecondary} style={{ textAlign: 'center' }}>
          {detail}
        </Txt>
      )}
      {action && <Button {...action} />}
      {secondary && <Button {...secondary} variant="ghost" />}
    </Card>
  );
}
export function Loading() {
  const { colors } = useTheme();
  return (
    <View style={{ padding: 40 }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}
export function CategoryBadge({ icon, colorId }: { icon: string; colorId: string }) {
  const { categoryColor } = useTheme();
  const color = categoryColor(colorId);
  return (
    <View
      style={{
        width: 40,
        height: 40,
        borderRadius: 14,
        backgroundColor: `${color}1A`,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} color={color} size={20} />
    </View>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  detail?: string;
  icon?: string;
}
export function Select({
  label,
  value,
  options,
  onChange,
  placeholder = 'Выберите',
  disabled = false,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const sheet = useRef<BottomSheetModal>(null);
  const { colors } = useTheme();
  const renderBackdrop = useCallback(
    (props: React.ComponentProps<typeof BottomSheetBackdrop>) => (
      <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} />
    ),
    [],
  );
  return (
    <View style={{ gap: 6 }}>
      <Txt kind="caption" color={colors.textSecondary}>
        {label}
      </Txt>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${options.find((option) => option.value === value)?.label ?? placeholder}`}
        disabled={disabled}
        onPress={() => sheet.current?.present()}
        style={{
          minHeight: 52,
          borderRadius: 16,
          backgroundColor: colors.surface,
          borderColor: colors.controlBorder,
          borderWidth: 1,
          paddingHorizontal: 16,
          paddingVertical: 12,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Txt style={{ flex: 1 }}>
          {options.find((option) => option.value === value)?.label ?? placeholder}
        </Txt>
        <Icon name="chevron-down" color={colors.textSecondary} size={20} />
      </Pressable>
      <BottomSheetModal
        ref={sheet}
        snapPoints={['65%']}
        enableDynamicSizing={false}
        backdropComponent={renderBackdrop}
        backgroundStyle={{ backgroundColor: colors.surfaceElevated }}
        handleIndicatorStyle={{ backgroundColor: colors.controlBorder }}
      >
        <BottomSheetFlatList
          data={options}
          keyExtractor={(option: SelectOption) => option.value}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
          ListHeaderComponent={
            <View
              style={{
                paddingBottom: 12,
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Txt kind="section">{label}</Txt>
              <IconButton icon="x" label="Закрыть" onPress={() => sheet.current?.dismiss()} />
            </View>
          }
          renderItem={({ item }: { item: SelectOption }) => (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected: value === item.value }}
              onPress={() => {
                onChange(item.value);
                sheet.current?.dismiss();
              }}
              style={{
                minHeight: 56,
                paddingVertical: 12,
                borderBottomColor: colors.border,
                borderBottomWidth: StyleSheet.hairlineWidth,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
              }}
            >
              {item.icon && <Icon name={item.icon} color={colors.primary} />}
              <View style={{ flex: 1 }}>
                <Txt>{item.label}</Txt>
                {item.detail && (
                  <Txt kind="caption" color={colors.textSecondary}>
                    {item.detail}
                  </Txt>
                )}
              </View>
              {item.value === value && <Icon name="check" color={colors.primary} />}
            </Pressable>
          )}
        />
      </BottomSheetModal>
    </View>
  );
}
