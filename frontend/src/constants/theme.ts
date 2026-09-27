import { Platform } from 'react-native';

export const ThemeTokens = {
  // Base - My Melody light palette
  background: '#FFFFFF',
  surface: '#F5F5F5',
  surfaceTrack: '#E8E8E8',
  borderSubtle: '#E8E8E8',
  borderDashed: '#FFB6D9',
  textPrimary: '#333333',
  textSecondary: '#666666',
  textTertiary: '#999999',
  placeholder: '#999999',

  // Brand - Rosa My Melody
  brandText: '#E75A94',
  brandFill: '#E75A94',
  brandDeepSurface: '#FFB6D9',
  brandSoftText: '#C63368',

  // Semantics
  incomeText: '#A8D5BA',
  incomeFill: '#A8D5BA',
  expenseText: '#FF6B6B',
  expenseFill: '#FF6B6B',
  pendingText: '#FFB84D',
  pendingBg: '#FFF3E0',
  paidBg: '#E8F5E9',
  overdueBg: '#FFEBEE',

  // Category Colors
  categories: {
    Alimentación: '#FF9142',
    Transporte: '#6B9BD1',
    Servicios: '#FFB84D',
    Entretenimiento: '#E75A94',
    Salud: '#A8D5BA',
    Hogar: '#6B9BD1',
    Compras: '#FFB6D9',
    Otros: '#999999',
    Nómina: '#A8D5BA',
    Freelance: '#6B9BD1',
  } as Record<string, string>,
} as const;

export const Colors = {
  dark: {
    text: ThemeTokens.textPrimary,
    background: ThemeTokens.background,
    backgroundElement: ThemeTokens.surface,
    backgroundSelected: ThemeTokens.surfaceTrack,
    textSecondary: ThemeTokens.textSecondary,
    border: ThemeTokens.borderSubtle,
    primary: ThemeTokens.brandFill,
  },
  light: {
    text: ThemeTokens.textPrimary,
    background: ThemeTokens.background,
    backgroundElement: ThemeTokens.surface,
    backgroundSelected: ThemeTokens.surfaceTrack,
    textSecondary: ThemeTokens.textSecondary,
    border: ThemeTokens.borderSubtle,
    primary: ThemeTokens.brandFill,
  },
} as const;

export type ThemeColor = keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'Manrope',
    display: 'Sora',
    mono: 'Courier',
  },
  default: {
    sans: 'normal',
    display: 'normal',
    mono: 'monospace',
  },
});

export const Spacing = {
  base: 8,
  half: 4,
  one: 8,
  two: 16,
  three: 20,
  four: 24,
  five: 32,
  six: 40,
} as const;

export const Radii = {
  full: 999,
  card: 20,
  button: 14,
  input: 14,
  icon: 12,
  sm: 6,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 80;
export const MaxContentWidth = 800;
