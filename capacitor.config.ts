import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lagharicommunication.app',
  appName: 'Laghari Communication',
  webDir: 'dist',
  android: {
    // Production HTTPS backend (https://api.laghari.isywarecloud.com/api/v1) — mixed content disabled.
    allowMixedContent: false,
    backgroundColor: '#FCFBF9',
  },
};

export default config;
