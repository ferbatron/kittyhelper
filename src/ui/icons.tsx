import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Briefcase,
  CalendarDays,
  Car,
  ChartColumn,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Download,
  Ellipsis,
  Gamepad2,
  Gift,
  Grid2X2,
  HeartPulse,
  House,
  Landmark,
  List,
  Moon,
  Plus,
  RotateCcw,
  Settings,
  Shapes,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  Sun,
  Trash2,
  Utensils,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useTheme } from './theme';

const icons: Record<string, LucideIcon> = {
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  'arrow-down-left': ArrowDownLeft,
  'arrow-up-right': ArrowUpRight,
  bell: Bell,
  'book-open': BookOpen,
  briefcase: Briefcase,
  calendar: CalendarDays,
  car: Car,
  chart: ChartColumn,
  check: Check,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  help: CircleHelp,
  habits: ClipboardCheck,
  download: Download,
  more: Ellipsis,
  'gamepad-2': Gamepad2,
  gift: Gift,
  grid: Grid2X2,
  'heart-pulse': HeartPulse,
  house: House,
  landmark: Landmark,
  list: List,
  moon: Moon,
  plus: Plus,
  'rotate-ccw': RotateCcw,
  settings: Settings,
  shapes: Shapes,
  'shopping-bag': ShoppingBag,
  'shopping-basket': ShoppingBasket,
  sparkles: Sparkles,
  sun: Sun,
  trash: Trash2,
  utensils: Utensils,
  wallet: Wallet,
  x: X,
};
export const editableIconIds = [
  'shopping-basket',
  'utensils',
  'car',
  'house',
  'heart-pulse',
  'shopping-bag',
  'gamepad-2',
  'wallet',
  'gift',
  'briefcase',
  'landmark',
  'book-open',
  'habits',
  'sparkles',
  'shapes',
];

export function Icon({
  name,
  size = 24,
  color,
}: {
  name: string;
  size?: number;
  color?: string | undefined;
}) {
  const { colors } = useTheme();
  const Component = icons[name] ?? Shapes;
  return (
    <Component
      size={size}
      color={color ?? colors.textPrimary}
      strokeWidth={1.8}
      accessible={false}
    />
  );
}
