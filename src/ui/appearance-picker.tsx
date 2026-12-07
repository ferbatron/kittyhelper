import { Pressable, View } from 'react-native';
import { colorIds, useTheme } from './theme';
import { editableIconIds, Icon } from './icons';
import { Txt } from './components';

export function AppearancePicker({
  iconId,
  colorId,
  onIcon,
  onColor,
}: {
  iconId: string;
  colorId: string;
  onIcon: (value: string) => void;
  onColor: (value: string) => void;
}) {
  const { colors, categoryColor } = useTheme();
  return (
    <>
      <View style={{ gap: 8 }}>
        <Txt kind="caption" color={colors.textSecondary}>
          Иконка
        </Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {editableIconIds.map((id) => (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityLabel={`Иконка ${id}`}
              accessibilityState={{ selected: id === iconId }}
              onPress={() => onIcon(id)}
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: id === iconId ? colors.primarySoft : colors.surface,
                borderWidth: id === iconId ? 2 : 0,
                borderColor: colors.primary,
              }}
            >
              <Icon name={id} color={id === iconId ? colors.primary : colors.textSecondary} />
            </Pressable>
          ))}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Txt kind="caption" color={colors.textSecondary}>
          Цвет
        </Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {colorIds.map((id) => (
            <Pressable
              key={id}
              onPress={() => onColor(id)}
              accessibilityRole="radio"
              accessibilityLabel={`Цвет ${id}`}
              accessibilityState={{ selected: id === colorId }}
              style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  backgroundColor: categoryColor(id),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {id === colorId && <Icon name="check" size={20} color={colors.background} />}
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    </>
  );
}
