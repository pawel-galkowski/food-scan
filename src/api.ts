import { Platform } from 'react-native';

const DEV_API_PORT = 3001;

// The Android emulator reaches the host machine through 10.0.2.2; iOS and web can use localhost.
const defaultApiUrl =
  Platform.OS === 'android' ? `http://10.0.2.2:${DEV_API_PORT}` : `http://localhost:${DEV_API_PORT}`;

export const apiUrl = process.env.EXPO_PUBLIC_API_URL || defaultApiUrl;
