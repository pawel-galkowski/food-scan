# Publishing food-scan for free, and using it on a phone

Follow-up changes, in the order that gets the app onto a phone with the least work.
Check each provider's current limits before you rely on them: free tiers change.

## What is already done

- The app keeps the log and the goals on the phone, so it needs no account and no database.
- The Scan screen, the calendar, the manual entry, the backup file and the goal rules work on the emulator.
- The analysis service already limits scans per client (per minute and per day) and binds to loopback by default.

## 1. Put the analysis service on a public HTTPS address

The phone cannot reach `localhost` or `10.0.2.2` once the app leaves your machine.

`render.yaml` in the repository is a Render blueprint: a free web service with HTTPS on `*.onrender.com`, `HOST=0.0.0.0` (the service must listen on every interface inside the container), and `GEMINI_API_KEY` marked `sync: false`, so Render asks for the value in the dashboard and it never goes into git.

- [ ] Create a free Render account and connect the GitHub repository.
- [ ] Choose **New > Blueprint**, pick `food-scan`, and apply `render.yaml`.
- [ ] When Render asks for `GEMINI_API_KEY`, paste the key from the local `.env`. Do this in the dashboard only, never in the repository.
- [ ] Wait for the first deploy, then open `https://<service-name>.onrender.com/health`. It must answer `{ "ok": true }`.
- [ ] Keep the scan limits on (`RATE_LIMIT_MAX_REQUESTS`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_SCANS_PER_DAY`). They are the only guard on the Gemini quota.
- [ ] Free services sleep after about 15 idle minutes and wake in under a minute. The app's 25 second timeout covers the wake, and `HOST` is already set for you.
- [ ] Write down the service URL. If the name is taken, Render adds a suffix; use the URL it shows.
- [ ] If the cold start is annoying, add a free uptime ping every 10 minutes so the service stays awake.

## 2. Point the app at that address

The repository now enforces it: `app.config.js` stops a release build when `EXPO_PUBLIC_API_URL` is missing or has no `http://` / `https://` prefix, and `src/api.ts` throws in a release bundle that has no value. The `10.0.2.2` and `localhost` fallbacks stay for development only.

- [x] Keep the emulator and simulator defaults for development only.
- [x] Make a release build fail when the variable is missing, instead of falling back to `10.0.2.2`.
- [ ] Create the build variable for the `preview` environment (needs an Expo account and `eas login`):
      `eas env:set --name EXPO_PUBLIC_API_URL --value https://food-scan-api.onrender.com --environment preview --visibility plaintext`
- [ ] Run `eas build -p android --profile preview`. The `preview` profile in `eas.json` reads the `preview` environment and makes an APK.

## 3. Fill in the app identity

- [ ] Set the real name in `app.json` (`name`, `slug`); `food-scan` is a working title.
- [ ] Set `android.package` and `ios.bundleIdentifier`, for example `com.yourname.foodscan`. These cannot change after the first install without a new app.
- [ ] Write the camera and photo-library permission text in the `expo-image-picker` plugin config (`cameraPermission`, `photosPermission`), so iOS shows a sentence that explains the photo goes to Google Gemini for the estimate.
- [ ] Check the icon, the adaptive icon and the splash screen at phone size.

## 4. Make the first build

- [ ] Create a free Expo account and run `eas init`, then `eas build:configure`.
- [x] `eas.json` holds the `preview` profile: `distribution: internal`, `environment: preview` and `android.buildType: apk`.
- [ ] Add `android.package` if you want another name than `com.pawelgalkowski.foodscan`. It cannot change after the first install.
- [ ] Run `eas build -p android --profile preview`. The free plan can do this; check the current build quota on `expo.dev/pricing`.
- [ ] Save the Android keystore and its password. Losing them means you cannot update the app you already installed.
- [ ] Install the APK on the phone from the build page link, or with `adb install`. Allow "install unknown apps" for the browser or file manager you use.

## 5. Give the app to yourself and to other people, without a store

- [ ] Attach the APK to a GitHub Release, so the download link is stable and free.
- [ ] Tell people that Android shows a warning for a sideloaded app and that they must choose "Install anyway".
- [ ] Optional: EAS Update pushes JavaScript fixes without a new APK. Check the free monthly limit first.
- [ ] Note the gap: there is no automatic update. A new version means a new APK and a manual install.

## 6. iOS on a phone

- [ ] Use Expo Go or a development build while the app is only for you. Both are free.
- [ ] Any build that runs on a real iPhone needs a paid Apple Developer account (99 USD a year) for signing. There is no free path to a lasting iPhone install.
- [ ] The iOS Simulator build is free but runs on a Mac only.

## 7. Stores, if you want a public listing later (not free)

- [ ] Google Play: one-time 25 USD registration. A new personal account also needs a closed test with 12 testers for 14 days before production.
- [ ] Apple App Store: 99 USD a year.
- [ ] Both stores need a privacy policy page, a description, screenshots and the data-safety form. The photo leaves the phone, so say where it goes and that it is not stored by the service.

## 8. Decide what the free service costs you

- [ ] Check the Gemini free-tier requests per day for your project in AI Studio, and set the server's daily limit below it.
- [ ] Add a global daily cap in `server/rate-limit.mjs`, so one shared public URL cannot drain the quota even with per-client limits.
- [ ] Write down what happens at the cap: the app already offers "Add without a photo", so the log still works.
- [ ] Check the Gemini free-tier data terms. On the free tier Google may use the photos to improve its products; the paid tier does not. Say this in the app or in the privacy note.

## 9. Test on the real phone before you call it published

- [ ] Scan a photo with the camera, with the library, and with a refused permission.
- [ ] Scan with the server stopped: the alert must still offer a typed entry.
- [ ] Set a goal and macro goals, close the app, open it again, and check the values stay.
- [ ] Export a backup, clear the app data, restore the file, and check the meals and the goal come back.
- [ ] Rotate the phone, use a small screen, and check the tab bar does not cover the backup button.
- [ ] Run it on the oldest Android version you want to support.

## 10. Paperwork in the repo

- [ ] Add a short privacy note to the app (what is sent, to whom, what is kept on the phone).
- [ ] Add a `CHANGELOG.md` or a release note per APK, so an installed copy can be matched to a version.
- [ ] Check the license before a public release. `LICENSE` is PolyForm Strict 1.0.0: it lets people read and run the code, but not redistribute it or publish their own version. That is fine for an app you publish yourself, and it stops others from shipping a copy.
- [ ] Update `README.md` with the release steps and the real API URL variable, and drop the "nothing is committed" note from `NEXT-STEPS.md` now that the backlog is on the remote.

## 5. Checks and delivery without GitHub Actions

GitHub Actions is not used for this repository. Run the checks locally before you merge or build.

- [ ] Run `npm test`.
- [ ] Run `npx tsc --noEmit`.
- [ ] Run `EXPO_PUBLIC_API_URL=https://food-scan-api.onrender.com NODE_ENV=production npx expo config --type public --json` to confirm the release config loads.
- [ ] Build the Android APK by hand when needed: `eas build -p android --profile preview`.
- [ ] Build locally on G: only: `scripts/android-build.sh`. It keeps the Gradle home and every temp file on G:, because C: is the system disk and a full C: stops the build with "not enough disk space" (`Za mało miejsca na dysku`). The Android SDK and the emulator image stay on C: and are only read. The APK lands in `android/app/build/outputs/apk/release/app-release.apk`.
- [ ] Render deploys the analysis service automatically when `main` changes, because the service is connected to this repository. No extra step is needed.
- [ ] Add `GEMINI_API_KEY` only in the Render dashboard, never in the repository.
