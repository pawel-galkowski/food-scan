import { Platform } from 'react-native';

const DEV_API_PORT = 3001;

// Development only: the Android emulator reaches the host machine through 10.0.2.2,
// iOS and web through localhost.
const developmentApiUrl =
  Platform.OS === 'android' ? `http://10.0.2.2:${DEV_API_PORT}` : `http://localhost:${DEV_API_PORT}`;

/**
 * app.config.js stops a release build without the variable. This guard covers a bundle
 * made another way: a shipped app must never point at the emulator address, because a
 * phone cannot reach it and every scan would fail.
 */
function missingApiUrl(): never {
  throw new Error(
    'EXPO_PUBLIC_API_URL is not set. A release build needs the analysis service address, ' +
      'for example https://food-scan-api.onrender.com.',
  );
}

export const apiUrl =
  process.env.EXPO_PUBLIC_API_URL || (__DEV__ ? developmentApiUrl : missingApiUrl());
