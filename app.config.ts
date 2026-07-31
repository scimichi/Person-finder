import type { ExpoConfig } from 'expo/config';

// Keys come from the environment so nothing secret lands in git.
// See .env.example — copy it to .env and fill in your own values.
const googleMapsAndroidKey = process.env.GOOGLE_MAPS_ANDROID_KEY ?? '';
const googleMapsIosKey = process.env.GOOGLE_MAPS_IOS_KEY ?? '';

const config: ExpoConfig = {
  name: 'Person Finder',
  slug: 'person-finder',
  version: '1.0.0',
  orientation: 'portrait',
  scheme: 'personfinder',
  userInterfaceStyle: 'automatic',
  newArchEnabled: true,

  icon: './assets/icon.png',

  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.personfinder.app',
    config: {
      googleMapsApiKey: googleMapsIosKey,
    },
    infoPlist: {
      // iOS shows these verbatim in the permission dialog, so they need to
      // explain the "even when closed" part or the request reads as a trick.
      NSLocationWhenInUseUsageDescription:
        'Person Finder shows your location to the people you have chosen to share it with.',
      NSLocationAlwaysAndWhenInUseUsageDescription:
        'Person Finder keeps your location up to date for the people you share with, even when the app is closed. You can pause sharing at any time.',
      UIBackgroundModes: ['location', 'fetch'],
      ITSAppUsesNonExemptEncryption: false,
    },
  },

  android: {
    package: 'com.personfinder.app',
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#0B1220',
    },
    edgeToEdgeEnabled: true,
    config: {
      googleMaps: {
        apiKey: googleMapsAndroidKey,
      },
    },
    permissions: [
      'ACCESS_COARSE_LOCATION',
      'ACCESS_FINE_LOCATION',
      'ACCESS_BACKGROUND_LOCATION',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_LOCATION',
      'POST_NOTIFICATIONS',
      'WAKE_LOCK',
    ],
  },

  plugins: [
    'expo-router',
    [
      // Must supply an image: the plugin emits a reference to a
      // `splashscreen_logo` drawable either way, and Android resource linking
      // fails outright if nothing was generated to satisfy it.
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 180,
        resizeMode: 'contain',
        backgroundColor: '#0B1220',
      },
    ],
    [
      'expo-location',
      {
        locationAlwaysAndWhenInUsePermission:
          'Person Finder keeps your location up to date for the people you share with, even when the app is closed.',
        locationWhenInUsePermission:
          'Person Finder shows your location to the people you have chosen to share it with.',
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
      },
    ],
  ],

  experiments: {
    typedRoutes: true,
  },

  extra: {
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,

    // EAS needs to know which project on expo.dev this build belongs to.
    // Supplied by the environment so the repo isn't tied to one Expo account —
    // set EXPO_PROJECT_ID (locally, `eas init` writes it for you). Unset is
    // fine for `expo start`; only cloud builds require it.
    eas: {
      projectId: process.env.EXPO_PROJECT_ID,
    },
  },
};

export default config;
