import { createContext, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useApplication } from '@/bootstrap/context';

export const light = {
  background: '#F4F2FA',
  surface: '#FFFFFF',
  surfaceSecondary: '#EBE7F5',
  surfaceElevated: '#FFFFFF',
  textPrimary: '#241D35',
  textSecondary: '#696176',
  border: '#DCD5E9',
  controlBorder: '#867A98',
  primary: '#6650D8',
  onPrimary: '#FFFFFF',
  primarySoft: '#EAE3FF',
  success: '#1E7456',
  successSoft: '#E2F4EB',
  danger: '#B53652',
  dangerSoft: '#FBE7ED',
  warning: '#845714',
  scrim: 'rgba(21,18,30,0.36)',
};
const dark: typeof light = {
  background: '#15121E',
  surface: '#211C2E',
  surfaceSecondary: '#2D263D',
  surfaceElevated: '#352C48',
  textPrimary: '#F5F1FF',
  textSecondary: '#BDB3CE',
  border: '#4A3E5E',
  controlBorder: '#9385AD',
  primary: '#B8A6FF',
  onPrimary: '#211738',
  primarySoft: '#3B2F59',
  success: '#75D7AF',
  successSoft: '#173D32',
  danger: '#FF91A8',
  dangerSoft: '#4A2534',
  warning: '#F0CB7A',
  scrim: 'rgba(0,0,0,0.56)',
};
export const colorIds = ['purple', 'blue', 'teal', 'green', 'amber', 'pink', 'gray'] as const;
const categoryColors = {
  light: ['#6B53DE', '#386FD6', '#238A91', '#448458', '#A66B18', '#B84D85', '#777080'],
  dark: ['#BAA7FF', '#8DB4FF', '#70CFD3', '#98D5A5', '#E8BF73', '#EDA3C9', '#C0B7CC'],
};
interface Theme {
  colors: typeof light;
  dark: boolean;
  categoryColor(id: string): string;
}
const ThemeContext = createContext<Theme>({
  colors: light,
  dark: false,
  categoryColor: () => light.primary,
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const app = useApplication();
  const system = useColorScheme();
  const { data: mode = 'system' } = useQuery({
    queryKey: ['settings', 'theme'],
    queryFn: app.settings.theme,
  });
  const isDark = mode === 'dark' || (mode === 'system' && system === 'dark');
  const colors = isDark ? dark : light;
  const categoryColor = (id: string) =>
    categoryColors[isDark ? 'dark' : 'light'][
      Math.max(colorIds.indexOf(id as (typeof colorIds)[number]), 0)
    ]!;
  return (
    <ThemeContext.Provider value={{ colors, dark: isDark, categoryColor }}>
      {children}
    </ThemeContext.Provider>
  );
}
export const useTheme = () => useContext(ThemeContext);
