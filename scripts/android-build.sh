#!/usr/bin/env bash
# Builds the release APK with every build file on G:, so the system disk C: stays
# free. Run it from anywhere in the repo: scripts/android-build.sh
#
# The Android SDK and the emulator image still live on C:. They are only read (the
# SDK costs a little temp space), so they do not fill the disk. The Gradle home and
# all temp files are the parts that grow by gigabytes, and those go to G:.
set -euo pipefail

CACHE_ROOT=${ANDROID_BUILD_CACHE:-/g/build-cache}

export GRADLE_USER_HOME="$CACHE_ROOT/gradle"
export TMPDIR="$CACHE_ROOT/tmp"
export TEMP="$CACHE_ROOT/tmp"
export TMP="$CACHE_ROOT/tmp"
export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-https://food-scan-api.onrender.com}"
export NODE_ENV=production

mkdir -p "$GRADLE_USER_HOME" "$TMPDIR"

cd "$(dirname "$0")/../android"
# One ABI is enough for the emulator and half the build time. Drop the flag for a
# universal APK on a phone.
./gradlew assembleRelease -PreactNativeArchitectures=x86_64 "$@"

echo "APK: android/app/build/outputs/apk/release/app-release.apk"
