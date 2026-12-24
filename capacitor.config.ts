import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lagharicommunication.app',
  appName: 'Laghari Communication',
  webDir: 'dist',
  android: {
    // Development QA build only: allow HTTPS WebView (https://localhost) to call LAN HTTP backend (192.168.18.253:4010).
    // Revert to false once the backend is served over HTTPS.
    allowMixedContent: true,
    backgroundColor: '#FCFBF9',
  },
};

export default config;
