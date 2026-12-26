/**
 * Clean Mobile Authentication Screen
 * Laghari Communication Management System
 *
 * Authenticates via Email / Username + Password and resolves role & authorized portal automatically.
 * No demo login shortcuts, development badges, or manual role bypass controls.
 */

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Input } from '../components/ui/input';
import { PasswordInput } from '../components/ui/password-input';
import { Checkbox } from '../components/ui/checkbox';
import { useAuth } from '../store/authContext';
import { businessSettingsService } from '../services/settings/businessSettingsService';
import { POWERED_BY_TEXT } from '../constants/config';
import { getDefaultRouteForUser } from '../constants/routes';
import {
  User,
  Lock,
  ArrowRight,
  Loader2,
} from 'lucide-react';

export interface LoginScreenProps {
  onLoginSuccess?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const { login, error, clearError } = useAuth();
  const settings = businessSettingsService.getSettings();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    clearError();

    if (!username.trim()) {
      setFormError('Email or username is required.');
      return;
    }
    if (!password) {
      setFormError('Password is required.');
      return;
    }

    setIsSubmitting(true);
    const result = await login({
      username: username.trim(),
      password,
      rememberMe,
    });
    setIsSubmitting(false);

    if (result.success && result.data) {
      if (onLoginSuccess) {
        onLoginSuccess();
      } else {
        const targetRoute = getDefaultRouteForUser(result.data.user);
        window.location.replace(targetRoute);
      }
    } else if (result.error) {
      setFormError(result.error);
    }
  };

  const activeError = formError || error;

  return (
    <div className="h-full w-full flex flex-col bg-[#FCFBF9] overflow-y-auto no-scrollbar overflow-x-hidden select-none">
      <div className="relative w-full max-w-[420px] mx-auto px-6 py-6 flex flex-col justify-between min-h-full">
        {/* TOP ATMOSPHERIC ORANGE GLOW */}
        <div
          className="absolute top-0 left-0 right-0 h-[28%] pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 90% 100% at 50% 0%, rgba(249, 115, 22, 0.16) 0%, rgba(249, 115, 22, 0.04) 55%, transparent 100%)',
          }}
        />

        {/* BRANDING HEADER */}
        <div className="relative z-10 pt-10 pb-2 text-left">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="space-y-1.5"
          >
            <div className="inline-flex items-center gap-2 mb-2">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#FB923C] to-[#EA580C] text-white font-semibold text-sm flex items-center justify-center shadow-sm shadow-orange-500/20 overflow-hidden">
                {settings.logoUrl ? (
                  <img src={settings.logoUrl} alt={settings.businessName} className="h-full w-full object-contain" />
                ) : (
                  'LC'
                )}
              </div>
              <span className="text-sm font-semibold text-slate-800 tracking-tight">
                {settings.businessName || 'Laghari Communication'}
              </span>
            </div>
            <h1 className="text-[28px] sm:text-[30px] font-semibold tracking-tight text-slate-900 leading-tight">
              Log In
            </h1>
            <p className="text-[14px] text-slate-500 leading-normal">
              Sign in with your account credentials to continue.
            </p>
          </motion.div>
        </div>

        {/* LOGIN FORM */}
        <form onSubmit={handleSubmit} className="relative z-10 my-auto pt-4 pb-4">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08, duration: 0.3 }}
            className="space-y-2 mb-[18px]"
          >
            <label
              htmlFor="login-username"
              className="text-[12px] font-semibold text-slate-700 tracking-tight flex items-center gap-1"
            >
              <span>EMAIL / USERNAME</span>
              <span className="text-orange-500" aria-hidden="true">*</span>
            </label>
            <Input
              id="login-username"
              name="username"
              type="text"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="username"
              required
              aria-required="true"
              aria-invalid={Boolean(activeError)}
              placeholder="Enter email or username"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (formError) setFormError(null);
              }}
              leftIcon={<User className="h-5 w-5 text-slate-400" />}
              error={Boolean(activeError)}
              disabled={isSubmitting}
              className="h-14 rounded-[18px] border-[#E9E7E3] bg-white shadow-2xs focus-visible:border-orange-500 focus-visible:ring-2 focus-visible:ring-orange-500/20 text-sm"
            />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.14, duration: 0.3 }}
            className="space-y-2 mb-[16px]"
          >
            <label
              htmlFor="login-password"
              className="text-[12px] font-semibold text-slate-700 tracking-tight flex items-center gap-1"
            >
              <span>PASSWORD</span>
              <span className="text-orange-500" aria-hidden="true">*</span>
            </label>
            <PasswordInput
              id="login-password"
              name="password"
              autoComplete="current-password"
              required
              aria-required="true"
              aria-invalid={Boolean(activeError)}
              placeholder="Enter your password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (formError) setFormError(null);
              }}
              leftIcon={<Lock className="h-5 w-5 text-slate-400" />}
              error={Boolean(activeError)}
              disabled={isSubmitting}
              className="h-14 rounded-[18px] border-[#E9E7E3] bg-white shadow-2xs focus-visible:border-orange-500 focus-visible:ring-2 focus-visible:ring-orange-500/20 text-sm"
            />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2, duration: 0.3 }}
            className="flex items-center justify-between text-[14px] mb-[22px] pt-0.5"
          >
            <Checkbox
              id="login-remember-me"
              name="rememberMe"
              label={<span className="text-[14px] text-slate-700 font-normal">Remember me</span>}
              checked={rememberMe}
              onCheckedChange={setRememberMe}
              disabled={isSubmitting}
              className="h-4.5 w-4.5 rounded-[5px] border-slate-300"
            />
          </motion.div>

          {activeError && (
            <motion.div
              role="alert"
              aria-live="polite"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium mb-4"
            >
              {activeError}
            </motion.div>
          )}

          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.24, duration: 0.3 }}
          >
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-14 rounded-[18px] bg-gradient-to-r from-[#FB923C] via-[#F97316] to-[#EA580C] hover:opacity-95 active:scale-[0.99] text-white font-semibold text-base shadow-md shadow-orange-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-60 select-none"
            >
              {isSubmitting ? (
                <Loader2 className="h-5 w-5 animate-spin text-white" />
              ) : (
                <>
                  <span>Login</span>
                  <ArrowRight className="h-[18px] w-[18px] text-white shrink-0" />
                </>
              )}
            </button>
          </motion.div>
        </form>

        {/* FOOTER */}
        <div className="relative z-10 pt-6 pb-2 safe-bottom text-center space-y-0.5 opacity-80">
          <p className="text-xs text-slate-400 font-normal">{POWERED_BY_TEXT}</p>
        </div>
      </div>
    </div>
  );
};
