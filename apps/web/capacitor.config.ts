import type { CapacitorConfig } from '@capacitor/cli';
import appConfig from '../../packages/core/src/app.config.json';

const config: CapacitorConfig = {
  appId: appConfig.appId,
  appName: appConfig.name,
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#F6F1E7',
    allowMixedContent: false,
  },
};

export default config;
