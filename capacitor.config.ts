import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lagharicommunication.app',
  appName: 'Laghari Communication',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#FCFBF9',
  },
};

export default config;
