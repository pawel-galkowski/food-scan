# food-scan

A small Expo app that turns a photo of a meal into calorie entries, plus the Express service that does the vision analysis.

Take a photo, the server names every food on the plate with a calorie range, and the app logs one entry per food against a daily goal. A calendar tab keeps the month in view.

Estimates are approximate by nature: the app is a convenience for keeping a food log, not a medical or dietary instrument.

## What it does

- **One entry per food.** A burger and fries arrive as two items with their own ranges, instead of one blended number.
- **Ranges, not false precision.** Every scanned food carries a low/high range (for example 500–700 kcal); the saved entry keeps the middle of that range and the range itself as context.
- **A way in without a photo.** "Add without a photo" takes a name and a calorie count straight into today's log, so a spent scan limit or a server that is down does not cost the day's entry. The alert after a failed scan offers the same button, so a dead end becomes a typed entry instead of a re-shoot.
- **Portions that scale honestly.** A 2x portion doubles the range together with the midpoint, so the entry cannot claim two portions at one portion's calories. Portions run in half steps from 0.5x to 3x.
- **Plate clean-up on the server.** Names that describe the same dish are merged rather than summed, and small condiments (ketchup, sauces, dips) are folded into the dish they came with, so a smear of sauce is counted but never becomes its own row.
- **A daily goal and a calendar.** Today's intake against the goal, then a month grid, a selected-week bar chart with averages, and the meals of any day, all editable and removable.
- **Optional macro goals.** Protein, carbs and fat targets in grams, protein first. The Scan screen shows today's grams against each target with a small bar; a macro without a target still shows its amount, without a bar.
- **Local only.** The log lives in the device's AsyncStorage. No account, no sync, no analytics. A stored log that cannot be read is reported and copied aside rather than shown as an empty day.
- **A backup file.** "Back up or restore your log" writes the log and the goals to a JSON file and hands it to the share sheet, so it can go to Drive, a laptop or a new phone. Reading such a file back adds only the meals the log does not have yet: a restore never removes or changes an entry, and restoring the same file twice changes nothing. A file that carries a goal sets it only on a phone that still has the default goal: a goal you set on this phone is kept, because it may be newer than the backup.

## Requirements

- Node.js 22.18 or newer. The tests import the TypeScript source directly, which relies on Node's built-in type stripping; the app was developed on Node 24.
- The Expo tooling for SDK 57 (`npx expo`) and Expo Go on a phone, or an emulator/simulator
- A Google Gemini API key for the analysis service

## Setup

```bash
npm install
```

Create a `.env` file in the project root (it is gitignored, alongside `.env*.local`):

```bash
GEMINI_API_KEY=your-key-here
GEMINI_MODEL=gemini-3.5-flash-lite   # optional, this is the default
PORT=3001                            # optional
MAX_UPLOAD_BYTES=10485760            # optional, 10 MiB by default
HOST=127.0.0.1                       # optional, loopback by default
RATE_LIMIT_MAX_REQUESTS=10           # optional, scans per client per window
RATE_LIMIT_WINDOW_MS=60000           # optional, rate-limit window in ms
RATE_LIMIT_MAX_SCANS_PER_DAY=50      # optional, scans per client per rolling day
```

## Run it

Two processes: the analysis service and the app.

```bash
# terminal 1 - the analysis service
npm run server          # or: PORT=3001 node server/index.mjs

# terminal 2 - the app
npm start               # then press a for Android, i for iOS
```

Where the app looks for the service:

- Android emulator: `http://10.0.2.2:3001` (the emulator's alias for the host).
- iOS simulator and web: `http://localhost:3001`.
- A physical phone: set `EXPO_PUBLIC_API_URL=http://<your-computer-ip>:3001` before `npm start`, because the phone cannot reach your `localhost`, and start the service with `HOST=0.0.0.0` so it accepts connections from the network.
- A release build has no fallback. Without `EXPO_PUBLIC_API_URL`, `app.config.js` stops the build with an error, and a release bundle made another way throws when `src/api.ts` loads. The `10.0.2.2` and `localhost` addresses are for development only.

The service listens on `127.0.0.1` unless `HOST` says otherwise, so by default only this machine can reach it. `/analyze` has no authentication and spends your Gemini quota on every call, which is why exposing it is an explicit opt-in: use `HOST=0.0.0.0` (or one interface address) only on a network you trust, and never on a public one. The startup log warns when the bound address is not loopback. `/analyze` also accepts only 10 requests per minute from one client address and answers `429` with a `Retry-After` header beyond that, so a LAN client cannot drain the model quota. A second budget caps one client at 50 scans per rolling 24 hours, which is what stops a slow burn across a day; tune them with `RATE_LIMIT_MAX_REQUESTS`, `RATE_LIMIT_WINDOW_MS` and `RATE_LIMIT_MAX_SCANS_PER_DAY`.

The app needs the camera (or photo library) permission. On a machine without a real camera you can boot an Android emulator with a still image as its camera; `AGENTS.md` has the exact command used here.

## Tests

```bash
npm test
```

70 `node:test` cases that need no API key and no network:

- `server/items.test.mjs` — duplicate merging, the condiment fold, and the head-word guard that keeps `Ketchup Chips` a dish while folding `Ketchup`.
- `server/rate-limit.test.mjs` — the scan limits: the allowed count, the wait the oldest slot imposes, the window sliding rather than resetting in blocks, per-client budgets, the one-second floor on `Retry-After`, and the daily cap holding even when the minute budget is free.
- `src/nutrition.test.mts` — the range, midpoint and portion scaling together, the midpoint fallback for items without a range, a range clipped at the per-entry ceiling, and a portion that must be refused.
- `src/scan-limit.test.mts` — the wait wording from seconds through hours to a full day, the alert built from `Retry-After` plus the server's `reason`, and the fallback when either is missing.
- `src/meal-log.test.mts` — reading the stored log back, the portion default for meals saved before portions existed, and an unreadable value thrown as an error instead of returned as an empty log, while single bad records are still dropped.
- `src/goals.test.mts` — the daily goal and a macro goal accepted only as a whole number inside their ranges, with empty and unreadable values refused, and the restore rule that a phone on the default goal takes the file's goal while a phone with its own goal keeps it.
- `src/backup.test.mts` — a backup that reads back as the same meals, the goal travelling with the log, an unusable goal dropped, a bare meal list accepted, a file from a newer app version, another app's JSON, a broken record and a missing meal list all refused or dropped, and a restore that adds only unseen meals, keeps the current log's version of a meal, and keeps the log in the order meals were logged.

## The analysis endpoint

```
GET  /health
     -> { "ok": true }

POST /analyze        multipart/form-data, field name: photo
     -> { "items": [
            { "name": "Cheeseburger",
              "minCalories": 500,
              "maxCalories": 700,
              "ingredients": ["bun", "beef", "cheese"],
              "confidence": 0.82 }
        ] }
```

The reply is constrained by a response schema, so the model cannot answer with prose. Failures are explicit: `400` for a missing photo, `500` when `GEMINI_API_KEY` is not configured, `502` when the vision service fails, `422` when the photo came back with no storable calories, and `429` when one client exceeds the scan limit. The `422` body carries `guesses`, the names the model did report, so the app opens a typed entry with the drink or dish already named. A result with confidence below 60% says on the card that the estimate is a guess. That `429` body also names the budget in `reason` (`window` or `day`), and the app words it as a scan limit with the wait from `Retry-After` instead of showing a generic error. Uploaded photos are held in memory for the request and are never written to disk.

## Project layout

```
App.tsx                     root component: tabs, meal state, persistence, editors
index.ts                    Expo entry point

src/api.ts                  base URL of the analysis service
src/scan-limit.ts           wording for a refused scan and its Retry-After
src/nutrition.ts            calorie, portion and estimate rules
src/goals.ts                daily and macro goal rules, no storage import
src/storage.ts              AsyncStorage read/write, sets an unreadable log aside
src/meal-log.ts             parses the stored log, rejects corrupt records
src/backup.ts               writes the log to a backup file, reads one back, merges a restore
src/stats.ts                per-day totals and period averages
src/date.ts                 day keys, week and month grids, date labels
src/theme.ts                palette
src/types.ts                Meal, MealDraft, MealEdit, Tab
src/screens/ScanScreen.tsx      scan, estimate card, portion stepper, today's log
src/screens/CalendarScreen.tsx  month grid, week bars, day list, period totals
src/components/SheetModal.tsx   shared bottom-sheet chrome for the editors
src/components/MealEditor.tsx   add a meal by hand, rename, fix calories, set portions
src/components/BackupSheet.tsx  share the log as a file, restore it from one
src/components/GoalEditor.tsx   daily goal and the optional macro goals

server/index.mjs            Express API and the Gemini request
server/items.mjs            normalizeItems: merge duplicates, fold condiments
server/items.test.mjs       unit tests for those rules
server/rate-limit.mjs       sliding-window scan limiter
server/rate-limit.test.mjs  unit tests for the limiter

shared/limits.json          calorie ceiling and item count, read by both sides

AGENTS.md                   notes for working on this repo (Expo version, emulator)
ABOUT.md                    how the app works end to end
NEXT-STEPS.md               status and backlog
```

## Limits

`shared/limits.json` keeps the app and the service on the same numbers:

| Limit | Value |
| --- | --- |
| Calories per entry | 1 – 5,000 kcal |
| Foods per scan | 6 |

App-only limits: portions 0.5x – 3x in half steps, daily goal 500 – 10,000 kcal (default 2,200), macro goals 1 – 1,000 g each and optional.

## Known gaps

- Identification is not stable: the same photo can come back as different foods on different runs. The splitting, merging and scaling rules are deterministic; the naming is not.
- The endpoint occasionally answers `503`-style errors when the model is busy; the app surfaces the message but does not retry automatically.
- A stored log that is not valid JSON cannot be repaired in the app: it is copied to `food-scan:meals:v1:unreadable` and the visible log starts empty. Restoring a backup file into that empty log works.
- A restored file is read with `fetch`, not the `File` class. In Expo Go the picker copies its choice into a cache folder that `File` may not open, and it answers "Missing READ permission" for that copy.

`ABOUT.md` explains why the rules are what they are, and `NEXT-STEPS.md` lists what is still open.

## License

[PolyForm Strict 1.0.0](./LICENSE) — source-available, not open source.

You may read this code and run it for personal, hobby, study or other non-commercial purposes, and use it as an end user would. You may **not** redistribute it, publish it as your own app, or make changes and new works based on it. The software comes with no warranty.
