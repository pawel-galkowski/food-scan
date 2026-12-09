# Next steps: scan splitting, calorie ranges, condiments

Status notes and a backlog for the multi-food plate feature. Nothing here is committed yet: the working tree holds the changes (`server/`, `shared/`, `src/`, `App.tsx`, `AGENTS.md`, `.gitignore`).

## Where it stands

- `POST /analyze` returns `{ items: [{ name, minCalories, maxCalories, ingredients, confidence }] }` via a `responseSchema`, so the model cannot answer with free-form prose.
- The app shows one card per food with its range, and "Add N items to today's log" creates one entry per item at the range midpoint (`normalizeEstimate`).
- Ranges are persisted on the meal (`caloriesLow` / `caloriesHigh`) and the editor shows "Photo estimate: X–Y kcal…". Typing a calorie count drops the range, because the user's number replaces the estimate.
- A meal can be logged without a photo ("Add without a photo" on the scan panel, reusing `MealEditor` with no meal passed in), so a spent scan limit, an unreachable server or a missing camera still leaves a usable log. Typed entries carry no range and no estimate confidence. The alert after a failed scan offers the same button.
- A stored log that cannot be parsed is no longer read as an empty one: `parseMealLog` in `src/meal-log.ts` throws, `loadMeals` copies the raw value to `food-scan:meals:v1:unreadable` and rethrows, and the root component shows a notice instead of a blank day.
- Portion scaling lives in `scaleEstimate`, which scales the range together with the midpoint (regression fixed after a 2x scan saved 1x with doubled calories). A range bound that scaling pushes past the per-entry ceiling is clipped to 5,000 kcal instead of being dropped, so a large portion still shows a range.
- Small condiments are folded into the largest dish in two places: a prompt clause, and the deterministic `foldCondiments` in `server/items.mjs` (the item's head word must be the condiment and its max ≤ 100 kcal, so "Ketchup" folds while "Ketchup Chips" and "French Fries with Ketchup" stay dishes). Calories still count, no extra entry appears.
- Verified: `node --check server/*.mjs`, `npm test` (42 cases over the merge, condiment, portion, scan-limit, limit-message and stored-log rules), `npx tsc --noEmit`, live `/analyze` on a burger plate and a salmon plate, and emulator scans at 1x and 2x.

## Work left

1. ~~Confirm the emptied log survives a relaunch.~~ Done: after deleting the six test entries, then force-stopping Expo Go and cold-booting the emulator, the app reloaded the stored log and showed `0 kcal`, `2,200 left`, `0%`, "Nothing logged today yet."
2. **Emulator is flaky on this machine.** Expo Go ANR'd inside its own "New update available, downloading…" banner and then sat on "Loading from 10.0.2.2:8081…" until it was force-stopped; a cold boot took 215 s that round (55 s when Expo Go is idle). Tooling gotchas worth remembering:
   - The `exp://10.0.2.2:8081` intent can silently no-op while Expo Go is backgrounded; use `adb shell monkey -p host.exp.exponent -c android.intent.category.LAUNCHER 1` or retry once the launcher is settled.
   - `adb shell uiautomator dump /sdcard/x.xml && adb shell cat /sdcard/x.xml` sometimes yields 0 bytes; `adb pull /sdcard/x.xml` works. Dumping before the launcher finishes also writes nothing.
   - The dev API was answering on port 3001 during this work but was not running at the end of the session; restart it with `PORT=3001 node server/index.mjs` before scanning (the agent shell exports `PORT=0`).
3. ~~Re-test the condiment fold on a photo with a visibly separate sauce cup.~~ Done, with a generated photo of grilled chicken, rice and a ketchup cup standing on the plate: the model folded the ketchup into the food (name and ingredients) and the app showed `LIVE ESTIMATE · 2 FOODS` — chicken 160–240 and rice 130–200 — and logged exactly those two entries, no ketchup row. Note the model now *always* obeys the prompt clause, so the deterministic `foldCondiments` safety net never fires on live photos; it is covered by the unit check only.
4. ~~Decide on the model reporting one dish twice.~~ Done: `mergeDuplicates` in `server/items.mjs` runs before the condiment fold and collapses names that describe one dish, unioning the ranges instead of summing them — one burger stays one burger however it is named. A name is first cut at its trimmings (`with`/`and`/`plus`/`served…`, or a comma), so `Cheeseburger with French Fries` reduces to `Cheeseburger`; two names merge only when the shorter one starts the longer (`Grilled Chicken` / `Grilled Chicken Breast`) or shares its head word (`Cheeseburger` / `Bacon Cheeseburger`). That keeps `French Fries` and `Cheeseburger with French Fries` apart, instead of wrongly unioning them into one 300–900 kcal entry.

## Model accuracy observations

- The same photo of grilled chicken and rice came back as "Grilled Squid" twice through `curl` and as "Grilled Chicken Breast" once through the app; identification is not stable, only the split and folding are.
- A hot dog plate with separate mustard and ketchup cups returned `Hot Dog with Bun` + `French Fries with Dips` (mustard and ketchup in `ingredients`), so the sauces are counted, never listed separately.
5. **Nothing is committed or pushed**, per the standing instruction.

## Improvement ideas

### Estimate quality
- Use the model's `confidence` instead of only displaying it: hide or flag items below ~60%, and show the plate-level uncertainty in the header.
- Ask for a portion basis per item (e.g. "about 1 handful", "half the plate") so the user can tell why an item is 650 kcal.
- Sanity-check the sum of items against a plate-level estimate in the same response; if they diverge by more than ~40%, ask the model again or widen the range.
- ~~Merge near-duplicate names server-side~~ — done in `mergeDuplicates` (head-word rule); ~~"ketchup chips" guard for the condiment rule~~ — done in `isCondiment`.

### Editing and UX
- Let the user edit an item's range in the meal editor with a two-handle slider instead of dropping to a single number.
- Add a "split this item" and "merge these two" action on the result card, for the snack-plus-main cases the model insists on splitting.
- Show a day-level range ("1,120–1,480 kcal") on the home card while any meal still has a photo range, rather than only a midpoint total.
- Undo snackbar after deleting a meal, instead of the destructive confirm dialog every time.
- Show folded condiments as a chip on the parent dish ("incl. ketchup") so nothing appears to vanish.
- Keep the last analysis cached so a back-navigation or a failed request does not force a re-scan.

### Robustness
- The endpoint occasionally returns 503 ("model is currently experiencing high demand"). Add a short retry with backoff and a "Try again" button on the result card instead of a generic error.
- Log the raw model JSON when schema parsing fails, so a bad response can be reproduced offline.
- Add a request timeout, and keep the photo so retry does not need a new capture.

### Condiment rule
- Move the condiment word list and the 100 kcal threshold into `shared/limits.json` alongside the other limits.
- ~~Guard the rule against names where the condiment word is the dish ("ketchup chips", "chilli con carne")~~ Done: the item folds only when the condiment word is its head noun, so `Ketchup` folds and `Ketchup Chips` stays a dish. A side named like a container ("Ketchup Cup") no longer folds either — acceptable while the prompt clause does the real work.

### Testing
- ~~Unit tests for `normalizeItems`~~ Done in `server/items.test.mjs` (`node:test`, run with `npm test`): merge unions, the fries-plus-`with`-fries case staying split, condiments folding into the largest dish only, the head-word guard, and the per-meal ceiling. `scaleEstimate` is covered by `src/nutrition.test.mts`: the range, midpoint and portion scale together, an item without a range falls back to its midpoint, a high end past the ceiling is clipped rather than dropped, and a portion over the per-entry limit returns `null`.
- A fixture test for the schema-parse path with a recorded model response, so prompt or schema edits cannot silently break parsing.
