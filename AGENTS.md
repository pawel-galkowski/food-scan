# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.

## Emulator camera on Windows

The `Pixel_6` AVD's `hw.camera.back=virtualscene` renders a green mosaic on this machine, so "Take photo" captures an unusable frame. Boot the emulator with a still image as the back camera instead (verified on Emulator 37.2.13.0):

```bash
EMU="$LOCALAPPDATA/Android/Sdk/emulator/emulator.exe"
"$EMU" -avd Pixel_6 \
  -camera-back "imagefile:C:/Users/pawel/AppData/Local/Temp/foodcam.jpg" \
  -camera-front none \
  -no-snapshot-load
```

- The flags apply to this launch only: a normal Android Studio start goes back to `virtualscene`. No `config.ini` edit is needed.
- The image file has to exist while the emulator runs. The camera shows that one still for every capture, so every scan gets the same photo.
- Any real food photo works. The verified test shot (a salmon and rice plate) analyzed as "Grilled Salmon with Rice, 350 kcal, 95% confidence".

### Fallback: headless launch when the window hangs

A windowed launch can hang in GPU init instead of booting: the log stops at `Deciding if GLDirectMem/Vulkan should be...`, sometimes after `Failed to import memory to ColorBufferGl: 204` / `error: 1281`, and a crash-consent dialog blocks startup. This headless, software-rendered variant boots reliably (verified 2026-12-04, ~55 s to `Boot completed`). There is no emulator window, so drive it through `adb`:

```bash
EMU="$LOCALAPPDATA/Android/Sdk/emulator/emulator.exe"
"$EMU" -avd Pixel_6 \
  -camera-back "imagefile:C:/Users/pawel/AppData/Local/Temp/foodcam.jpg" \
  -camera-front none \
  -no-snapshot-load \
  -no-window -gpu swiftshader_indirect -feature -Vulkan
```

- `-gpu swiftshader_indirect -feature -Vulkan` is what gets past the hang; adding `-no-window` keeps the guest framebuffer off the host GPU.
- Verified headless: boot, `adb exec-out screencap` shows the real app UI, "Take photo" captures the imagefile still, and the whole scan/crop/log flow works.
- If a launch hangs, kill it before retrying (check `tasklist` for `emulator.exe` and `qemu-system-x86_64.exe`; kill the recorded PIDs, never by name pattern).
- Boot readiness: `grep "Boot completed"` in the emulator log, then `adb devices` showing `emulator-5554 device`.
- Tapping "Take photo" once killed the emulator (`device 'emulator-5554' not found`) on a normal AVD start. Boot with the imagefile camera above before a scan check.

## Builds go to G:, never C:

C: is the system disk and has reached 0 bytes free, which stops the Gradle build with `java.io.IOException: Za mało miejsca na dysku` (not enough disk space). Keep every build file on G:.

- Build with `scripts/android-build.sh`. It sets `GRADLE_USER_HOME`, `TMPDIR`, `TEMP` and `TMP` to `/g/build-cache`.
- Never run `./gradlew` from `android/` with the default environment: that writes the Gradle home and the CMake work to C:.
- The Android SDK (`%LOCALAPPDATA%/Android/Sdk`) and the AVD stay on C: and are only read. Do not delete them to free space; delete `/g/build-cache/*` or Gradle caches instead.
- To free space on C:, the Gradle cache (`~/.gradle/caches`) is safe to delete. Ask the user first.
