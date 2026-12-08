import React, { useState, useEffect } from 'react';
import { cn } from '../../utils/cn';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { BusinessSettings } from '../../types/settings';

export type LogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'launch' | 'splash';

export interface BusinessLogoProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: LogoSize;
  showText?: boolean;
  invertText?: boolean;
  containerVariant?: 'light' | 'transparent' | 'glass';
  className?: string;
}

export const BusinessLogo: React.FC<BusinessLogoProps> = ({
  size = 'md',
  showText = false,
  invertText = false,
  containerVariant = 'light',
  className,
  ...props
}) => {
  const [settings, setSettings] = useState<BusinessSettings>(() =>
    businessSettingsService.getSettings()
  );
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    const unsubscribe = businessSettingsService.subscribe((updated) => {
      setSettings(updated);
      setImgError(false);
    });
    return unsubscribe;
  }, []);

  const hasCustomLogo = Boolean(settings.logoUrl && !imgError);

  // Dimensions for fallback badge (Square)
  const fallbackSizeClasses: Record<LogoSize, string> = {
    xs: 'h-7 w-7 text-[10px] rounded-lg',
    sm: 'h-8 w-8 text-xs rounded-xl',
    md: 'h-10 w-10 text-sm rounded-xl',
    lg: 'h-14 w-14 text-base font-semibold rounded-xl',
    xl: 'h-20 w-20 text-2xl font-semibold rounded-xl',
    launch: 'h-24 w-24 text-3xl font-semibold rounded-xl',
    splash: 'h-[96px] w-[96px] text-2xl font-semibold rounded-xl shadow-xs',
  };

  // Dimensions for custom logo container (Adaptive width & height)
  const customContainerSizeClasses: Record<LogoSize, string> = {
    xs: 'min-w-[28px] max-w-[80px] h-7 px-1 rounded-lg',
    sm: 'min-w-[32px] max-w-[100px] h-8 px-1.5 rounded-xl',
    md: 'min-w-[40px] max-w-[130px] h-10 px-2 rounded-xl',
    lg: 'min-w-[64px] max-w-[180px] h-14 px-3 rounded-xl',
    xl: 'min-w-[96px] max-w-[220px] h-20 px-4 rounded-xl',
    launch: 'min-w-[120px] max-w-[240px] h-24 px-5 rounded-xl',
    splash: 'w-[240px] max-w-[250px] h-[96px] max-h-[100px] bg-transparent border-0 shadow-none p-0 overflow-visible',
  };

  const textSizes: Record<LogoSize, string> = {
    xs: 'text-xs font-semibold',
    sm: 'text-sm font-semibold',
    md: 'text-base font-semibold',
    lg: 'text-lg font-semibold',
    xl: 'text-xl font-semibold',
    launch: 'text-2xl font-semibold',
    splash: 'text-2xl font-semibold',
  };

  const getContainerSurface = () => {
    if (size === 'splash') {
      if (!hasCustomLogo) {
        return 'bg-gradient-to-br from-orange-500 to-orange-600 text-white rounded-xl shadow-xs';
      }
      return 'bg-transparent border-0 shadow-none';
    }
    if (!hasCustomLogo) {
      // Fallback mark gets signature orange background
      return 'bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-xs border border-orange-400/40';
    }
    // Custom logo gets neutral/clean container so its native colors are preserved
    switch (containerVariant) {
      case 'transparent':
        return 'bg-transparent';
      case 'glass':
        return 'bg-white/90 backdrop-blur-md border border-white/60 shadow-md';
      case 'light':
      default:
        return 'bg-white border border-slate-200/80 shadow-2xs';
    }
  };

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)} {...props}>
      <div
        className={cn(
          'relative flex shrink-0 items-center justify-center transition-all',
          hasCustomLogo ? customContainerSizeClasses[size] : fallbackSizeClasses[size],
          getContainerSurface()
        )}
      >
        {hasCustomLogo ? (
          <img
            src={settings.logoUrl!}
            alt={settings.businessName}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className={cn(
              'object-contain block mx-auto select-none transition-transform',
              size === 'splash'
                ? 'max-w-full max-h-full scale-[1.45] origin-center'
                : 'h-full w-full max-h-[85%] max-w-[90%]'
            )}
          />
        ) : (
          /* Fallback Monogram: LC in crisp white font */
          <span className="font-semibold tracking-tight select-none">LC</span>
        )}
      </div>

      {showText && (
        <div className="flex flex-col min-w-0">
          <span
            className={cn(
              'leading-tight tracking-tight font-semibold truncate',
              textSizes[size],
              invertText ? 'text-white' : 'text-slate-900'
            )}
          >
            {settings.businessName}
          </span>
          {settings.tagline && size !== 'xs' && size !== 'sm' && (
            <span
              className={cn(
                'text-[10px] leading-tight mt-0.5 truncate',
                invertText ? 'text-orange-100/90' : 'text-slate-500'
              )}
            >
              {settings.tagline}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
