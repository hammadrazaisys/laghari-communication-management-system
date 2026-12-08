import { Capacitor } from '@capacitor/core';

export const Platform = {
  get OS(): 'web' | 'android' | 'ios' {
    const p = Capacitor.getPlatform();
    if (p === 'android' || p === 'ios') return p;
    return 'web';
  },
  get isWeb(): boolean {
    return !Capacitor.isNativePlatform();
  },
  get isNative(): boolean {
    return Capacitor.isNativePlatform();
  },
};
