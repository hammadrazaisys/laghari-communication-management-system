/**
 * Centralized Design System Tokens — Mobile Retail & Telecom Management UI
 * Palette: Primary Orange, White / Warm Off-White / Neutral Slate, Semantic Green/Amber/Red only.
 * Typography: Bundled Inter (400 Regular, 500 Medium, 600 SemiBold) + tabular-nums.
 */
export const THEME_COLORS = {
  primary: '#F97316',
  primaryDark: '#EA580C',
  primarySoft: '#FFF7ED',
  background: '#F8FAFC',
  surfaceWarm: '#FCFBF9',
  card: '#FFFFFF',
  textPrimary: '#111827',
  textSecondary: '#6B7280',
  border: '#E5E7EB',
  success: '#16A34A',
  successLight: '#ECFDF5',
  warning: '#D97706',
  warningLight: '#FFFBEB',
  error: '#DC2626',
  errorLight: '#FEF2F2',
} as const;

export const RADIUS_TOKENS = {
  control: 'rounded-lg', // 8px
  card: 'rounded-xl',    // 12px
  sheet: 'rounded-t-2xl sm:rounded-xl', // 16px mobile sheet
} as const;

export const SURFACE_TOKENS = {
  card: 'bg-white rounded-xl border border-slate-200/90 shadow-2xs',
  cardWarm: 'bg-[#FCFBF9] rounded-xl border border-slate-200/90 shadow-2xs',
  mutedPanel: 'bg-slate-50 rounded-lg border border-slate-200/70',
  primaryHighlight: 'bg-orange-50/70 rounded-xl border border-orange-200/80 shadow-2xs',
} as const;

export const TYPOGRAPHY = {
  display: 'text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900',
  h1: 'text-lg sm:text-xl font-semibold tracking-tight text-slate-900',
  h2: 'text-base sm:text-lg font-semibold tracking-tight text-slate-900',
  h3: 'text-sm sm:text-base font-semibold text-slate-900',
  title: 'text-sm font-semibold text-slate-900',
  body: 'text-sm font-normal text-slate-700 leading-relaxed',
  bodyMedium: 'text-sm font-medium text-slate-900',
  small: 'text-xs font-normal text-slate-500',
  caption: 'text-[11px] font-medium text-slate-500 uppercase tracking-wider',
  numericKpi: 'text-xl sm:text-2xl font-semibold tabular-nums tracking-tight text-slate-900',
} as const;
