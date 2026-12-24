import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Legends Hangout Android app. It opens the live website, so every website deploy reaches
 * the app without a reinstall. The site's own address is what Firebase sign-in and the media
 * upload Worker already accept. android-shell/ holds only the offline screen.
 */
const config: CapacitorConfig = {
  appId: 'io.github.legend200711.legendshangout',
  appName: 'Legends Hangout',
  webDir: 'android-shell',
  server: {
    url: 'https://legend200711.github.io/LegendLink-Frontend/#/home',
    errorPath: 'offline.html',
    androidScheme: 'https',
  },
  plugins: {
    // The site already pads for the status and navigation bars (viewport-fit=cover + env()).
    SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'cover', style: 'DARK' },
  },
  android: {
    backgroundColor: '#05080f',
    allowMixedContent: false,
  },
};

export default config;
