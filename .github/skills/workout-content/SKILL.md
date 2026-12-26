---
name: workout-content
description: Use when adding, editing or reviewing Kids Gym workouts, plans (missions), exercises, coaching cues, easier or harder variations, rep counts, timed targets or per-side practice.
---

# Author a Kids Gym workout

Start with the [safety guidance](../../../README.md) and [content validators](../../../src/content.ts). A mission is a `Plan`. Edit the starter JSON for a change meant for everyone; for a single household, use Parents rather than changing the defaults or editing SQLite.

## Choose what to reuse

- Search [plans.json](../../../content/plans.json) and [exercises.json](../../../content/exercises.json) first. If only the sets, target or rest differ, reuse the exercise and change the plan item. An exercise edit affects every plan that uses it.
- Keep existing IDs stable. Give genuinely new records unique lowercase, hyphenated IDs, starting with a letter or digit, at most 63 characters. Reference each new starter exercise from a plan.
- `exerciseId` selects the exercise; `illustration` selects its drawing. Reuse art only if the movement, equipment and cue fit **all three versions**. Follow [movement-illustrations](../movement-illustrations/SKILL.md) to check the ID mapping or add motion. A new ID pointing at an old drawing does not automatically get its bespoke variations.

## Write the exercise

Write for roughly 8-12 year olds. Use short, concrete instructions, not medical advice. Describe setup, a controlled movement and the return. Ask a grown-up to review suitability, equipment and supervision before children try it. Stop if anything hurts and tell an adult.

- Supply `id`, `name`, `equipment`, `illustration`, a one-sentence `summary`, 1-8 `steps`, 2-3 observable `cues` and specific `mistakes` to watch for. Check which single cue `coachingCue()` actually shows before reordering cues.
- Give both `easier` and `harder` a `name` and `how`. Prefer support, less range, slower control or a pause over more weight or speed. No weight plates or bars. Use `adultWatch: true` for supervision and `safety` for concrete hazards. Keep kettlebell swings supervised and optional.
- If a variation substitutes another movement, check `selectedExercise()` in [workout-state.js](../../../public/js/workout-state.js) and `guide()` / `supervision()` in [workout.js](../../../public/js/workout.js). The title, equipment, instructions and demonstration must agree.

## Build the mission

Use `row-and-core` as a model. Include `id`, `name`, `emoji`, `color` (`#RRGGBB`), `focus`, `description`, realistic `minutes` (5-90, including rests and both sides), `equipment` and any setup instructions in `adultNote`. `warmup` and `cooldown` contain timed `{ name, seconds, how }` entries, not exercise IDs.

Order `items` as practised. Each needs `exerciseId`, `sets` (1-6), `restSeconds` (0-300) and either `mode: "reps"` with `reps` (5-15 for starters) or `mode: "time"` with `seconds` (5-600). Include at least one main move. Use `optional: true` for a genuine bonus: skipping must not cost XP or badges. A `note` is a hint, not a timer or a safety flag.

### Worked example: shorter rowing intervals

The `row-and-core` item in `plans.json` sets the normal target:

```json
{ "exerciseId": "row-intervals", "mode": "time", "sets": 4, "seconds": 30, "restSeconds": 30 }
```

The `easier` object on `row-intervals` in `exercises.json` changes the clock as well as the words:

```json
{ "name": "Shorter bursts", "how": "Row for 20 seconds instead of the full time.", "seconds": 20 }
```

`targetFor()` keeps four sets and 30 seconds of rest **between** sets. Each easier set runs for 20 seconds. Omit an override to inherit the target. `seconds` only affects timed work; `reps` can also specify a count within a timed circuit. Neither changes `mode`.

Put `perSide: true` on the exercise, not the item. A variation can override it, including `false` for both sides together. One `side-plank` set is 15 seconds left, 5 to switch, 15 right, then rest or check-in. For reps, state the count **per side**; confirm once after both sides and putting equipment down.

## Check the result

1. In [store.ts](../../../src/store.ts), `loadSeedContent()` validates both files. `applySeed()` inserts missing IDs on startup, **not** updates to existing rows. Test in a fresh `DATA_DIR`. Parents' **Reset to starter** replaces the selected record; resetting a plan does not reset existing exercises. Never reset someone's data to preview a change. The one-time legacy target backfill matches specific variation text, not arbitrary future edits.
2. Run `npm run check` with Node 24+. [Store tests](../../../test/store.test.ts) enforce starter rules and currently expect six plans; update the count and README only for an intentional catalogue change. [Figure tests](../../../test/figures.test.ts) expect the planned and authored exercise IDs to match. Add focused [workout tests](../../../test/workout.test.ts) for new target or side behaviour.
3. For a local walkthrough, set `HOST` to `127.0.0.1`, a free `PORT`, a disposable `DATA_DIR` and fictional `KIDS` before `npm start`. Check mission setup, Learn and Do in each version, pause/resume, sides, rest and bonus skips. Check the parent editor and `/#/print/<plan-id>` on A4: the sheet shows base targets, cues and variation text, not every on-screen safety message. Put essential grown-up setup in `adultNote`.
