// Dynamic app config. app.json still holds the values; this file only adds a check,
// so a release build cannot ship a bundle that talks to the emulator address.
// Development keeps the fallback: without EXPO_PUBLIC_API_URL, `npx expo start`
// uses the local service on 10.0.2.2 (Android emulator) or localhost.
const MISSING_API_URL =
  'EXPO_PUBLIC_API_URL is not set. A release build needs the analysis service address, ' +
  'for example https://food-scan-api.onrender.com. Set it in the build environment: ' +
  'eas env:set --name EXPO_PUBLIC_API_URL --value <url> --environment preview --visibility plaintext';

/** A release build must name the service. A phone cannot reach 10.0.2.2. */
function assertApiUrlForRelease() {
  const apiUrl = (process.env.EXPO_PUBLIC_API_URL || '').trim();
  // EAS Build sets EAS_BUILD=true; prebuild, export and config run in production mode.
  const isRelease = process.env.EAS_BUILD === 'true' || process.env.NODE_ENV === 'production';
  if (!isRelease) return;

  if (!apiUrl) throw new Error(MISSING_API_URL);
  if (!/^https?:\/\//.test(apiUrl)) {
    throw new Error(`EXPO_PUBLIC_API_URL must start with http:// or https://, got "${apiUrl}".`);
  }
}

module.exports = ({ config }) => {
  assertApiUrlForRelease();
  return { ...config };
};
