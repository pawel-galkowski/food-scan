# About food-scan

A description of the whole app: what it is made of, how a photo becomes a log entry, and why the calorie rules look the way they do. For install and run commands see [README.md](./README.md); for what is still open see [NEXT-STEPS.md](./NEXT-STEPS.md).

## The idea

Calorie logging usually asks for a number the user does not have. food-scan asks for a photo instead, gets the model's best range per food, and keeps that range visible so the entry is honest about its uncertainty:

```
photo -> POST /analyze -> one item per food, each with a kcal range
      -> the user picks portions -> one saved entry per food
      -> today's total, the calendar, and a month of history
```

Two design decisions follow from that.

**A plate is several foods.** A burger with fries is two estimates, not one 900 kcal blur, so the user can scale or remove the fries without losing the burger. The model is told to split, and the server keeps that split stable.

**An estimate is a range.** The saved number is the midpoint, but the low and high ends travel with the meal (`caloriesLow`, `caloriesHigh`) and are shown in the editor. Totals use the midpoint only, so ranges never leak into arithmetic.

## Pieces

The app is an Expo SDK 57 / React Native app in JavaScript terms one screen deep: `App.tsx` owns all meal state and the two screens are presentational plus local UI state.

| Layer | Files | Job |
| --- | --- | --- |
| Entry | `index.ts` | `registerRootComponent(App)` |
| Shell | `App.tsx` | tab bar (Scan, Calendar), meal list, daily and macro goals, both editors, persistence |
| Screens | `src/screens/*` | scan and calendar views |
| Rules | `src/nutrition.ts`, `src/goals.ts`, `src/stats.ts`, `src/date.ts` | calorie/portion maths, goal ranges, period totals, calendar keys |
| Storage | `src/storage.ts` | AsyncStorage keys, record validation, defaults |
| Sheets | `src/components/*` | shared modal chrome and the two editors |
| Service | `server/index.mjs`, `server/items.mjs` | photo in, foods out, with the plate rules |

### What each file does

- **`App.tsx`** loads the log and the goals once, then keeps state in memory and writes back after every change. It also guards saving: a meal with unusable calories or a blank name is dropped before it can reach the list, and an edit cannot store a value outside the supported range.
- **`src/screens/ScanScreen.tsx`** shows today's total and progress against the goal, one row per macro (protein first) with the day's grams and, when a target is set, a bar against it, the scan panel (camera or library, cropped 4:3 at 0.8 quality), the estimate card with one row per food and a portion stepper, and today's log. Requests time out after 25 seconds instead of leaving the panel saying "Estimating calories…" forever.
- **`src/screens/CalendarScreen.tsx`** renders the visible month as a grid tinted by how close each day came to the goal, the selected week as bars with an average, and the selected day's meals with edit and remove actions. Averages only count days that have already started, so the middle of a month is not diluted by days that have not happened.
- **`src/nutrition.ts`** holds the calorie and portion rules and reads its ceiling from `shared/limits.json`, which the server reads too. One file, two runtimes, no drift.
- **`src/storage.ts`** validates what comes back from disk field by field, including that a stored day key names a real calendar day (`2026-02-31` is rejected rather than silently rolled into March). Meals written by an older version without a portion are read back as one portion.
- **`src/backup.ts`** wraps the log in a small envelope (`format`, `version`, `exportedAt`, `goal`, `meals`) and reads it back. The goal travels with the log, so a new phone does not start from the default. A goal the user set on this phone wins over the file's, since it may be newer than the backup; a file without a goal leaves the phone's goal alone. A file goes through the same `parseMealLog` as the stored log, so a restored record is validated like any other; a restore merges by id and lets the current log win, so it can never undo an edit or add a meal twice.
- **`server/items.mjs`** is the plate logic: clamp, drop what cannot be stored, merge duplicates, fold condiments. It is pure functions over plain objects and is covered by its own test file.

## The data model

```ts
type Meal = {
  id: string;            // timestamp + random suffix
  name: string;          // what the model called it, editable
  calories: number;      // total for the entry, never per portion
  portion: number;       // 0.5 - 3, half steps
  caloriesLow?: number;  // scanned range, dropped once calories are typed by hand
  caloriesHigh?: number;
  date: string;          // local day key, YYYY-MM-DD
  createdAt: string;     // ISO timestamp
  ingredients: string[];
  confidence: number;    // 0 - 1, as reported by the model
};

type MealDraft = Omit<Meal, 'id' | 'date' | 'createdAt'>;  // what a scan produces
type MealEdit  = Pick<Meal, 'name' | 'calories' | 'portion'>; // what the editor changes
```

Three stored keys, all versioned: `food-scan:meals:v1`, `food-scan:goal:v1` and `food-scan:macro-goals:v1`. The default goal is 2,200 kcal; a goal must fall between 500 and 10,000. A macro goal is 1 – 1,000 g, and `null` means the user set no target for that macro.

`date` is a local day key rather than a timestamp because every grouping in the app is by the calendar day the user experienced, not by UTC.

## From photo to entry

1. **Capture.** Camera or library, then the OS crop step at 4:3, quality 0.8.
2. **Upload.** `POST /analyze` as multipart `photo`, with an abort after 25 s. A per-client limit (10 scans per minute and 50 per rolling day by default) answers `429` with `Retry-After` before the upload is even parsed, so one client cannot drain the model quota — neither in a burst nor with a slow burn across a day. The body names the budget that ran out, so the app can say "daily scan limit reached" or "scanning too fast" with the real wait instead of a generic failure.
3. **Vision.** The server sends the image plus a prompt asking for one item per distinct food, condiments counted inside the dish they come with, and a realistic range per item. A response schema (`name`, `minCalories`, `maxCalories`, `ingredients`, `confidence`, all required) keeps the reply machine-readable.
4. **Plate rules (server).** `normalizeItems` clamps each bound into the shared range, drops items without a usable name or range, keeps at most six, merges duplicate dishes, then folds condiments. The result is what the app is offered.
5. **Drafting (app).** `normalizeEstimate` re-checks the same shape on the app side, orders each pair low/high, and computes the midpoint.
6. **Portions.** The user steps the portion; the card shows the scaled range as a preview.
7. **Saving.** `scaleEstimate` produces the final draft, and `App.tsx` adds ids and dates, with one last calories check before the list changes.

Point 5 exists because the app trusts no network response, and point 7 because no stored meal may poison totals. The duplication is deliberate: each layer is the one that would be wrong if the layer above were replaced.

## The calorie rules

**Clamping.** `normalizeCalories` accepts only a finite number that rounds to an integer inside 1–5,000. Anything else becomes `null`, and callers reject the meal rather than store it.

**Ranges.** Each item is ordered low/high and saved with the rounded midpoint as `calories`.

**Portions.** `stepPortion` moves in half steps and stops at 0.5 and 3. `scaleEstimate` scales the midpoint and both range bounds by the portion; if the scaled midpoint passes the per-entry ceiling it returns `null` and the screen explains how much the portion would have been. A range bound that scaling pushes past the ceiling is **clipped at 5,000 instead of dropped**, so a large 2x entry still shows a range (`4,400–5,000`) rather than losing its high end entirely. The scan card renders the same bounds through `scaleEstimate`, so the preview and the saved entry read alike.

**Editing.** A hand-typed calorie count replaces the estimate, so the range is cleared — the user's number is no longer the middle of a model range. Leaving the number untouched keeps the range, and the editor says so: "Photo estimate: 4,400–5,000 kcal. The saved total is the middle of that range."

## Merging duplicates and folding condiments

Both rules live in `server/items.mjs` and both are about names, not about guessing portions.

**What a dish is called.** `dishWords` cuts a name at its trimmings — `with`, `and`, `plus`, `on`, `in`, `served`, `topped`, or a comma — drops filler (`a`, `an`, `the`, `of`, `some`, `side`), and trims plurals. `Cheeseburger with French Fries` reduces to `[cheeseburger]`; `Grilled Chicken Breast` stays three words.

**Merging.** Two items are one dish when the shorter name starts the longer one (`Grilled Chicken` / `Grilled Chicken Breast`) or both end in the same head word and every shorter word appears in the longer (`Cheeseburger` / `Bacon Cheeseburger`). Merged ranges are **unioned, not summed**: one burger stays one burger however many times the model names it. Crucially, `French Fries` shares nothing with `Cheeseburger with French Fries`, so they stay apart instead of being fused into one 300–900 kcal entry.

**Folding.** A condiment is an item whose head word is in the condiment list (aioli, butter, cream, dip, dressing, honey, jam, ketchup, mayo, mayonnaise, mustard, oil, relish, salsa, sauce, sriracha, syrup, vinegar) **and** whose high end is at most 100 kcal. Folding adds its calories into the largest dish, so the ketchup is counted but no row appears for it. The head-word requirement is what keeps `Ketchup Chips` and `French Fries with Ketchup` as dishes; the 100 kcal ceiling is what keeps a bowl of soup from folding into a burger. Big sides that people order and eat on their own — guacamole, tzatziki, hummus — are deliberately not on the list.

Order matters: duplicates are merged first, so a dish described twice is one target for folding, then condiments are folded. Nothing here sums duplicates.

The prompt asks the model to fold condiments itself, and it reliably does. The deterministic pass is a safety net for the cases where it does not, and is exercised by the unit tests rather than by live photos.

## Interface

One screen at a time behind a tab bar, on a cream sheet over a dark green base:

- **Scan** — greeting and date, today's intake against the goal with a progress bar, the scan panel (with a photo-free entry next to the two photo buttons), the estimate card, today's log, a one-line disclaimer.
- **Calendar** — month total and average, the month grid tinted by goal progress (light sand, sand, amber, dark orange past the goal), the selected week's bars, the selected day's meals, a note that averages cover started days only.
- **Sheets** — `SheetModal` gives every editor the same dimmed backdrop, heading, fields, an inline error line and Cancel/confirm, so a validation message never loses the values being typed. `MealEditor` covers the photo-free entry too (no meal passed in), so a typed meal is validated exactly like an edited one.

The palette lives in `src/theme.ts` (ink, cream, mint, amber, green), and every screen takes its colours from there.

## Testing

`npm test` runs four suites with `node:test`, no network and no API key:

- `server/items.test.mjs` — clamping, dropping, duplicate merging (including the fries case that must stay split), condiment folding into the largest dish only, the head-word guard, the size ceiling, and the per-meal ceiling.
- `server/rate-limit.test.mjs` — the scan window against a controlled clock: how many scans a client gets, the wait it is told to take, the window sliding rather than resetting in blocks, the daily cap holding after the minute budget frees up, and one client never blocking another.
- `src/nutrition.test.mts` — range, midpoint and portion scaling together at 2x and 0.5x, the midpoint fallback when an item has no range, the clipped high end, and a portion that must be refused.
- `src/scan-limit.test.mts` — the wait a limit asks for, worded from seconds to "in 24 hours", and the 429 alert built from `Retry-After` and the server's `reason`, including when a body carries neither.

There is no test for the scan screen itself; the flows were checked by hand on an emulator, and `NEXT-STEPS.md` records what that covered.

## Known limitations

- **Naming is unstable.** The same photo has come back as different foods on different runs. What is deterministic is the split, the merge, the fold and the scaling.
- **No retry on a busy model.** A 503-style answer becomes an alert, and the user takes the photo again.
- **The log is per device.** It lives in AsyncStorage; the backup file shared from the Scan screen is the only copy that leaves the phone, and there is no sync between devices.

## Where to go next

`NEXT-STEPS.md` holds the backlog: model confidence driving the UI, per-item portion hints, a day-level range on the home card, retry with backoff, and a fixture test for the schema-parse path.
