# E2E tests (Maestro)

These flows run on an Android emulator or a phone with the food-scan app installed.
They check the screens that the unit tests cannot reach: navigation, the manual
entry, the goal round trip, the calendar and the backup sheet.

## Prerequisites

1. Java 17 or newer (`java -version`).
2. Maestro CLI installed (see https://docs.maestro.dev/maestro-cli/how-to-install-maestro-cli).
3. The app installed on the device:
   - Debug build: `npx expo run:android`
   - Or an EAS APK installed from the build page.
4. A device or emulator that `adb devices` lists as `device`.

The flows do not need the analysis service: every flow logs meals by hand, so
they run with the server stopped.

## Run

```sh
maestro test .maestro/smoke.yaml
maestro test .maestro/manual-meal.yaml
maestro test .maestro/goal-persist.yaml
maestro test .maestro/calendar.yaml
maestro test .maestro/backup-sheet.yaml
```

Run all flows in the folder:

```sh
maestro test .maestro/
```

Check the syntax of a flow without a device:

```sh
maestro check-syntax .maestro/smoke.yaml
```

## What each flow covers

| Flow | Checks |
| --- | --- |
| `smoke.yaml` | Cold start, empty log, both tabs, the calendar empty day |
| `manual-meal.yaml` | Add a meal by hand, fix its calories, remove it |
| `goal-persist.yaml` | Calorie and protein goals, both tabs, restart keeps them |
| `calendar.yaml` | A logged meal in the month, week and day cards; open it from the calendar |
| `backup-sheet.yaml` | Backup sheet with an empty log and with one meal |

Every flow starts with `launchApp: clearState: true`, so it wipes the app data
first. Run them on a test device, not on the phone that holds a real log.

## Notes

- The app id is `com.pawelgalkowski.foodscan` (see `app.json`).
- Never use `hideKeyboard` in a flow that has a sheet open. It sends Back, and
  Back closes the sheet (`onRequestClose`). Save with the Done key instead: the
  meal name field and the daily calorie field run `onSubmitEditing={save}`, so
  tap the field and use `pressKey: Enter`.
- A flow that taps a field and then types loses the first character, because the
  field is still taking focus. Type a throwaway character, run `eraseText`, then
  type the value. The flows do this for every field they tap.
- Run `waitForAnimationToEnd` after a tap that opens the keyboard.
- The backup button and the calendar day card are below the fold, so a flow has
  to reach them with `scrollUntilVisible`.
- Matchers such as `"^Scan$"` are anchored, so the tab label `Scan` does not
  also match the section title `Scan a meal`. Matchers such as
  `".*Nothing logged today yet.*"` match part of a longer sentence.
- The flows use the accessibility labels in the components (`Meal name`,
  `Total calories`, `Edit daily goal`, and so on). Renaming one breaks a flow
  until the flow is updated.
- The photo, permission and share-sheet cases stay manual: Maestro cannot grant
  or revoke a permission mid-flow on every device, and the system camera, file
  picker and share sheet are outside the app. Use `PUBLISHING.md` section 9 for
  those.
