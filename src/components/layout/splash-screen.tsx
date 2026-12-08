/**
 * Modern Minimal Animated Splash Screen
 * Laghari Communication Management System
 *
 * Implements:
 * 1. Warm off-white / light cream background with very subtle soft-orange radial glow.
 * 2. Centered configured Laghari Communication business logo (or LC fallback mark).
 * 3. Business name and small subtitle centered below logo.
 * 4. Professional sequence animation (logo fade/scale, text fade upward, subtle breathing).
 * 5. Automatic transition to Login / remembered route after approximately 3 seconds.
 * 6. Subtle provider credit at bottom: "Powered by iSysware Software Solutions".
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AppLogo } from '../branding/app-logo';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { POWERED_BY_TEXT, APP_SUBTITLE } from '../../constants/config';

export interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const settings = businessSettingsService.getSettings();
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    // Start exit fade at 2.7s, complete transition at ~3.0s
    const exitTimer = setTimeout(() => {
      setIsExiting(true);
    }, 2750);

    const completeTimer = setTimeout(() => {
      onComplete();
    }, 3050);

    return () => {
      clearTimeout(exitTimer);
      clearTimeout(completeTimer);
    };
  }, [onComplete]);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: isExiting ? 0 : 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="absolute inset-0 z-50 flex flex-col justify-between items-center bg-[#FAF9F6] text-slate-900 select-none overflow-hidden p-6 min-h-[100dvh]"
      >
        {/* Subtle soft-orange glow blur at the top */}
        <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-80 h-44 rounded-full bg-orange-200/30 blur-3xl pointer-events-none" />

        {/* Top spacer */}
        <div className="h-6" />

        {/* Centered Brand Lockup */}
        <div className="relative z-10 flex flex-col items-center text-center px-4 max-w-sm my-auto">
          {/* Logo only: subtle fade in + slight scale up, directly on background */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{
              opacity: 1,
              scale: 1,
            }}
            transition={{
              delay: 0.15,
              duration: 0.55,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="mb-7 flex items-center justify-center"
          >
            <AppLogo
              size="splash"
              showText={false}
            />
          </motion.div>

          {/* Business Name: subtle fade in */}
          <motion.h1
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              delay: 0.5,
              duration: 0.45,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="text-2xl font-semibold tracking-tight text-[#111827]"
          >
            {settings.businessName || 'Laghari Communication'}
          </motion.h1>

          {/* Subtitle: subtle fade in */}
          <motion.p
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              delay: 0.85,
              duration: 0.45,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="text-xs text-[#6B7280] font-medium mt-2.5 tracking-wide max-w-[290px] leading-relaxed"
          >
            {settings.tagline || 'Multi-Branch Telecom & Mobile Shop Management System'}
          </motion.p>
        </div>

        {/* Bottom Area - Subtle iSysware Credit */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.1, duration: 0.4 }}
          className="relative z-10 pb-4 text-center"
        >
          <p className="text-[11px] text-slate-400 font-medium tracking-wide">
            {POWERED_BY_TEXT}
          </p>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
