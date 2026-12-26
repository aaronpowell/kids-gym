---
name: movement-illustrations
description: Use when creating, fixing or reviewing Kids Gym workout animations, illustrated SVG exercise demos, poses, cue highlights, equipment, mirrored sides, athlete appearance in motion, reduced-motion stills or printed figures.
---

# Illustrate a Kids Gym movement

Read the [exercise](../../../content/exercises.json), its [plan items](../../../content/plans.json) and the easier and harder instructions. Identify the setup, working motion, return, points of contact and **one** visible teaching cue for each version. Show controlled technique, not a race. Have a grown-up review the demonstration against the instructions before children follow it. Use [workout-content](../workout-content/SKILL.md) for changes to the exercise, supervision or targets.

## Connect the drawing

Work in [figure-poses.js](../../../public/js/figure-poses.js). Trace `movement(key, id, version, side)` from the exercise's `illustration` key and `id`. Never infer a pose from free text.

- Reuse a builder for the same mechanics. A shorter workout interval alone needs no new clip. If versions change grip, support, equipment, tempo or range, show the difference in the builder. Use a new key for a distinct drawing.
- `drawings` maps each key to `[starterIdOrArray, builder, optionalCueIndex]`. For a shared key, preserve the old IDs and handle any ID-specific motion, as `row` does. `ILLUSTRATION_KEYS` is derived here and re-exported by [figures.js](../../../public/js/figures.js) for the parent gallery; do not maintain a second list.
- Builders receive `{ key, id, easy, hard }`. Test with the actual exercise ID: a nonmatching ID uses the base motion and first cue, while a gallery call without an ID can still select variants. Preserve this distinction for parent-created exercises. Check `coachingCue()` for zero-based cue selection and version-specific exceptions.

## Build a complete loop

Use `rep(box, pose, out, hold, back, rest)` for a reversible rep, `alternate(box, pose, duration, peak)` for alternating limbs, or `clip(box, duration, stills, sample)` for staged motion such as rowing. Input boxes are `[centreX, width, height]`, **not** SVG viewBoxes. Times and still samples are in seconds. `rep` passes eased progress from 0 to 1 and back; `clip` passes elapsed seconds.

### Worked pattern: whole-foot squat

`bodyweight-squat` uses `illustration: "squat"` and the registry entry `squat: ["bodyweight-squat", squatClip]`. The normal branch of `squatClip` reduces to this call inside the builder:

```js
return rep([15, 210, 289], (depth) => squat(depth, null, false), 1.4, 0.36, 1.15);
```

`squat()` moves the hips back and down while the ankles stay fixed. `p.focus = ["sole", p.legs[1].ankle]` marks the contact for "Whole foot on the floor". The stills sample standing at 0 and depth at 1.4 seconds. Easier adds a chair; harder takes 3 seconds down and pauses for 1. Neither changes the workout's rep count.

### Pose and equipment checks

- Start each sample with `body(hip, lean, front)` or `standing()`. Fill both `leg()` and `arm()` pairs. The floor is `y = 0`, up is negative, angles are degrees. Limb 0 is far in profile and the athlete's right facing front. Anchor planted hands and feet in floor coordinates; avoid stretching joints to reach a prop.
- Use `phase()`, `pulse()`, `mix()` or `between()` for smooth transitions. Compare just before and after each phase boundary and the loop seam, not just `frame(duration)` (it wraps to zero). Leave space for hair, shoes, gear and the highlight.
- Attach moving gear to the contact point. For example, `benchRow()` keeps the support hand fixed and passes the pulling hand to `p.weights`; easier returns `bandRow()` without the bench or weight. Reuse the named layers and `focusArt()` shapes in [figure-art.js](../../../public/js/figure-art.js). Add original local SVG there only for missing art.
- For a side-specific pose, check the front/profile mirror rules in `movement()` against the athlete's left and right. The renderer flips the entire scene, including equipment and focus. Alternating within a rep is different from a timed side switch; check the guidance in [workout.js](../../../public/js/workout.js).

## Keep one source for motion and stills

- [demo.js](../../../public/js/demo.js) passes the version, side and `athleteFor(kid)` to the shared renderer. Keep the selected face, hair, glasses, headband, jersey and shorts through `artwork(athlete, mono)`; do not paint a separate athlete for a move.
- `demonstration()` owns playback, **not** the workout clock. Reuse its pause, play, replay, half-speed and destroy lifecycle. No new timers. Choose readable setup and working samples for `illustration()` so Stills and reduced motion teach the same movement.
- For a sustained hold, check the `hold` condition in `demoView()` by key **and version**. Learn shows entry and release; Do uses the last still for holds. Keep that sample on the supported pose, not the release. [Print](../../../public/js/print.js) uses the normal version with `mono: true`; preserve the neutral athlete, outlines and arrows without colour, CSS or animation.

## Verify

1. Extend [figures.test.ts](../../../test/figures.test.ts) with a movement-specific assertion, such as fixed contact, sequence, mirroring or a substituted prop. It already samples 40 frames per version for bounds, limb lengths and real joint motion. Check that every still has a visible focus and a matching cue. Run `npm run check` on Node 24+.
2. With fictional profiles in a disposable `DATA_DIR`, inspect full loops and both sides where applicable at 390x844 and 768x1024. Try a customised athlete, Pause, Replay, Slow, Stills and system reduced motion. Check Learn, Do, hold/switch states and the parent thumbnail. Confirm the demo never drives the set timer and the cue, target and Stop stay visible. Check `/#/print/<plan-id>` in monochrome A4 preview for cropping or overlapping poses.
