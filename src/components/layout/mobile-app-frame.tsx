import React, { useEffect } from 'react';
import { Platform } from '../../utils/platform';
import { attachHorizontalDragScroll } from '../../utils/horizontalDragScroll';
import { cn } from '../../utils/cn';

export interface MobileAppFrameProps {
  children: React.ReactNode;
  className?: string;
  frameClassName?: string;
}

/**
 * MobileAppFrame
 * Ensures the phone-first mobile application is visually constrained to a realistic
 * phone viewport (~430px max width, centered on screen) in Web / AI Studio previews,
 * while utilizing full screen width on native Android/iOS.
 *
 * Applying [transform:translateZ(0)] establishes a CSS containing block so fixed children
 * (like bottom navigation, splash screen, profile drawer, modals) stay contained within
 * the mobile application frame rather than stretching across the entire desktop browser.
 */
export const MobileAppFrame: React.FC<MobileAppFrameProps> = ({
  children,
  className,
  frameClassName,
}) => {
  const isWeb = Platform.OS === 'web';

  useEffect(() => {
    if (!isWeb) return;
    return attachHorizontalDragScroll();
  }, [isWeb]);

  if (!isWeb) {
    // Native Mobile (Android/iOS) uses full device width and safe-area height
    return (
      <div
        className={cn(
          'w-full h-[100dvh] max-h-[100dvh] bg-[#F8FAFC] flex flex-col relative overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]',
          className
        )}
      >
        {children}
      </div>
    );
  }

  // Web Browser / AI Studio preview: Centered Phone Viewport
  return (
    <div
      className={cn(
        'h-[100dvh] max-h-[100dvh] w-full bg-[#F1F5F9] flex justify-center items-center overflow-hidden selection:bg-orange-100 selection:text-orange-900',
        className
      )}
    >
      <div
        className={cn(
          'w-full max-w-[430px] min-w-[320px] h-[100dvh] max-h-[100dvh] bg-[#F8FAFC] flex flex-col relative overflow-hidden shadow-lg [transform:translateZ(0)] isolate',
          frameClassName
        )}
      >
        {children}
      </div>
    </div>
  );
};
