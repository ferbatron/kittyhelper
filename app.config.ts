import type { ExpoConfig } from 'expo/config';

const variant = process.env.APP_VARIANT ?? 'production';
const suffix = variant === 'development' ? '.dev' : variant === 'preview' ? '.preview' : '';
const buildNumber = Number(process.env.KITTY_BUILD_NUMBER ?? '1');
if (!Number.isInteger(buildNumber) || buildNumber < 1 || buildNumber > 2100000000)
  throw new Error('KITTY_BUILD_NUMBER must be an integer between 1 and 2100000000');

const config: ExpoConfig = {
  name: suffix ? `KittyHelper ${variant === 'development' ? 'Dev' : 'Preview'}` : 'KittyHelper',
  slug: 'kittyhelper',
  platforms: ['android', 'ios'],
  version: '1.0.0',
  orientation: 'portrait',
  scheme: 'kittyhelper',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  ios: {
    bundleIdentifier: `app.kittyhelper.mobile${suffix}`,
    buildNumber: String(buildNumber),
    supportsTablet: true,
    infoPlist: { CFBundleAllowMixedLocalizations: true },
  },
  android: {
    package: `app.kittyhelper.mobile${suffix}`,
    versionCode: buildNumber,
    allowBackup: false,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#EDE7FF',
      monochromeImage: './assets/monochrome-icon.png',
    },
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    'expo-localization',
    [
      'expo-notifications',
      {
        icon: './assets/notification-icon.png',
        color: '#6650D8',
        enableRemoteNotifications: false,
      },
    ],
    [
      'expo-splash-screen',
      {
        image: './assets/splash.png',
        imageWidth: 120,
        backgroundColor: '#F4F2FA',
        dark: { backgroundColor: '#15121E' },
      },
    ],
    './plugins/withPrivateData',
    './plugins/withWindowsCMake',
    './plugins/withAndroidReleaseSigning',
  ],
  experiments: { typedRoutes: true },
};

export default config;
