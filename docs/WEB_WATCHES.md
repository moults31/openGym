# Health data with the web app (fork)

The upstream native iPhone app writes to Apple Health and talks to a Garmin watch through
Garmin's Connect IQ Mobile SDK. Neither is available inside Safari or an installed home-screen
web app. This fork gives the web app a simple path for **Apple Health** and keeps Garmin to a
manual `.fit` export, with no extra app, server settings, subscription or developer fee.

## Apple Health through a Shortcut

### One-time setup on the iPhone

1. In the Shortcuts app, create a new Shortcut named exactly **`openGym Health`**. **Show in
   Share Sheet** is not needed; the web app runs it by URL.
2. In the Shortcut's details, accept **Text** as input (and choose to run it from the URL as
   usual).
3. Add **Get Dictionary from Input** and give it **Shortcut Input**.
4. Add **Get Dictionary Value** for each key you want to use:
   - `activity` — Apple's workout type name, e.g. `Traditional Strength Training`, `Running`,
     `Walking`, `Cycling`, `Rowing`, `Elliptical`, `Stair Climbing`, `Yoga`, `Other`.
   - `start` — ISO date/time of the start.
   - `durationMin` — whole minutes.
   - `kcal` and `distanceKm` are present when openGym has them.
5. Add a **Choose from Menu** on `activity` (or start with one action for the type you use most):
   each case has a **Log Workout** action:
   - **Type**: the fixed Apple workout type for that case (for example Traditional Strength
     Training, Running, Cycling).
   - **Date**: `start`.
   - **Calories**: `kcal` when present.
   - **Distance**: `distanceKm` when present.
   - **Duration**: set the action's duration. On iOS versions where the Log Workout duration field
     does not accept a variable, use a fixed value (for example 60 minutes) or **Ask Each Time**,
     and correct it in the Fitness app later if needed.
6. Allow the Shortcut to write workouts and related health data when iOS first asks.

If you only train one way, skip the menu and put a single **Log Workout** action after the
dictionary steps; strength sessions are filed as Traditional Strength Training.

### Using it

After finishing a workout in the web app (or opening a past workout's options), tap
**Apple Health** / **Send to Apple Health**. Safari opens Shortcuts, the Shortcut logs the
workout in Apple Health, and you return to openGym. Health gets the activity type, start time,
estimated active calories, cardio distance and the workout in your rings; per-set weights and
reps stay in openGym. The native app still writes directly to HealthKit when installed.

The payload is built by `frontend/src/lib/apple-health-shortcut.js` from the same session rules
the native Health writer uses, so a workout is filed under the same type either way.

## Garmin Connect from the web app

There is no automatic openGym → Garmin path without the native openGym iPhone app (the Garmin
watch app talks through Garmin's Connect IQ Mobile SDK there) or a custom Connect IQ app
distributed through Garmin's store. Garmin Connect also has no consumer activity-upload API, and
sideloaded Connect IQ apps cannot use the settings interface in Garmin Connect.

The simple fallback needs no setup:

1. Finish a workout in the web app and tap **Export as .fit file** on the finish summary (or use
   **Workout options → Share → Export as .fit file** for an older workout).
2. The browser downloads `opengym-<date>-<time>.fit`.
3. On Garmin Connect's website, open **Import Data** and upload that file.

The file contains the strength sets, rests, and cardio laps the way the existing `.fit`
export writes them. This is a manual export, once per workout; the native app is still the
automatic route if you later build or install it.
