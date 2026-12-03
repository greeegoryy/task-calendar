import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.greeegoryy.dailyflow',
  appName: 'DailyFlow',
  webDir: 'dist',
  server: {
    hostname: 'localhost',
    iosScheme: 'capacitor'
  }
};

export default config;
