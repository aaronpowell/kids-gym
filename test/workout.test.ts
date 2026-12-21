import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateExercise } from "../src/content.ts";
import { CONTENT_DIR } from "../src/server.ts";
import { loadSeedContent } from "../src/store.ts";
// @ts-expect-error plain browser JS module without type declarations
import * as workout from "../public/js/workout-state.js";

const seed = loadSeedContent(CONTENT_DIR);
function target(id: string, version = "normal") {
  const item = seed.plans.flatMap((p) => p.items).find((i) => i.exerciseId === id)!;
  const exercise = seed.exercises.find((e) => e.id === id)!;
  return workout.targetFor(item, exercise, version);
}

describe("workout targets", () => {
  it("does not label an easier substitute with the original load or movement", () => {
    const move = (id: string) => seed.exercises.find((ex) => ex.id === id)!;
    for (const id of ["db-goblet-squat", "bench-row", "kb-deadlift", "kb-swing", "handle-push-up"]) {
      const ex = move(id);
      assert.equal(workout.selectedExercise(ex, "easier").name, ex.easier.name);
      assert.equal(workout.selectedExercise(ex, "normal").name, ex.name);
    }
    assert.equal(workout.selectedExercise(move("lateral-raise"), "easier").name, "Lateral Raise");
    assert.equal(workout.selectedExercise(move("row-intervals"), "easier").name, "Row Intervals");
  });

  it("runs the shorter row for 20 seconds in every set without shortening the rest", () => {
    const easier = target("row-intervals", "easier");
    const first = workout.startSet(easier);
    assert.equal(workout.targetText(easier), "20 sec");
    assert.equal(first.remainingMs, 20000);
    const rest = { ...first, ...workout.nextStep(first) };
    assert.equal(rest.remainingMs, 30000);
    assert.equal(workout.nextStep(rest).remainingMs, 20000);
    assert.equal(workout.startSet(target("row-intervals")).remainingMs, 30000);
  });

  it("times both sides with a hands-free changeover, retaining fractional time across pauses", () => {
    let state = workout.resume(workout.startSet(target("side-plank")), 200);
    const advance = () => { state = { ...state, ...workout.nextStep(state) }; };
    assert.deepEqual([state.side, workout.remaining(state, 200)], ["left", 15000]);
    assert.equal(workout.remaining(state, 15200), 0);
    advance();
    assert.equal(state.phase, "switch");
    assert.ok(state.remainingMs > 0);
    advance();
    state = workout.pause(workout.resume(state, 50000), 54625);
    assert.equal(workout.remaining(state, 80000), 10375);
    state = workout.resume(JSON.parse(JSON.stringify(state)), 90000);
    assert.deepEqual([state.side, workout.remaining(state, 90375)], ["right", 10000]);
    advance();
    assert.equal(state.phase, "rest");
    advance();
    assert.deepEqual([state.set, state.side, state.remainingMs], [2, "left", 15000]);
    advance();
    advance();
    advance();
    assert.equal(state.phase, "rate");
  });

  it("confirms both rep sides once and applies changes to reps or sides, not just labels", () => {
    const both = target("bench-row");
    assert.equal(workout.targetText(both), "10 left + 10 right");
    assert.equal(workout.nextStep(workout.startSet(both)).phase, "rest");
    assert.equal(workout.targetText(target("bench-row", "easier")), "10 reps");
    assert.equal(workout.targetText(target("mini-circuit", "easier")), "90 sec · 3 of each");
    const ex = seed.exercises.find((e) => e.id === "step-up")!;
    const edited = validateExercise({ ...ex, easier: { ...ex.easier, reps: 4 } });
    assert.equal(workout.targetFor({ mode: "reps", reps: 8 }, edited, "easier").reps, 4);
    assert.throws(() => validateExercise({ ...ex, easier: { ...ex.easier, seconds: 0 } }), /seconds/);
  });

  it("retains completed sets or the first side on early stop without finishing the exercise", () => {
    const item = { exerciseId: "side-plank" };
    const left = workout.startSet(target(item.exerciseId));
    assert.equal(workout.exerciseResult(left, item).practised, false);
    assert.equal(workout.exerciseResult(left, item, true).practised, true);
    const change = { ...left, ...workout.nextStep(left) };
    assert.equal(workout.exerciseResult(change, item).practised, true);
    const right = { ...change, ...workout.nextStep(change) };
    const rest = { ...right, ...workout.nextStep(right) };
    const result = workout.exerciseResult(rest, item);
    assert.deepEqual([result.completed, result.setsDone], [false, 1]);
    assert.equal(workout.exerciseResult(workout.nextStep(rest), item).setsDone, 1);
  });

  it("restores a v0.1 check-in and retries a saved attempt without generating a new ID", () => {
    const plan = seed.plans[0];
    const exercises = Object.fromEntries(seed.exercises.map((e) => [e.id, e]));
    const saved = {
      planId: plan.id, phase: "rate", set: 2, itemIdx: 1, version: "easier",
      results: [{ exerciseId: plan.items[0].exerciseId, completed: true, goodForm: true, effort: "easy" }],
      pending: { effort: "hard", goodForm: true },
    };
    const restored = workout.openWorkout(plan, exercises, saved);
    assert.deepEqual(restored.results, saved.results);
    const current = workout.exerciseResult(restored, plan.items[1]);
    assert.deepEqual([current.effort, current.reflection, current.setsDone, current.version], ["hard", "got-it", 2, "easier"]);
    const final = { ...restored, ...workout.stage("save"), results: [...restored.results, current] };
    const retry = workout.openWorkout(plan, exercises, JSON.parse(JSON.stringify(final)));
    assert.deepEqual(workout.submission(retry), workout.submission(final));
    assert.notEqual(retry.attemptId, workout.openWorkout(plan, exercises).attemptId);
  });
});
