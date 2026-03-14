import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.nemogramm.app',
  appName: 'NemoGramm',
  webDir: '../public',
  server: {
    androidScheme: 'https',
    url: 'http://10.0.2.2:3000',
    cleartext: true
  }
};

export default config;
