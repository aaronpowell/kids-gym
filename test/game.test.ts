import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BADGES,
  LEVELS,
  XP_RULES,
  buildBadgeStats,
  calculateStreak,
  calculateXp,
  earnedBadgeIds,
  levelFor,
  patchFor,
  weekStart,
  type ExerciseResult,
  type SessionSummary,
} from "../src/game.ts";

const result = (id: string, over: Partial<ExerciseResult> = {}) => ({
  exerciseId: id,
  completed: true,
  goodForm: false,
  effort: null,
  ...over,
});

describe("calculateXp", () => {
  it("rewards finishing, good form, effort checks, warm-up and cool-down", () => {
    const { total, breakdown } = calculateXp({
      planId: "p",
      warmupDone: true,
      cooldownDone: true,
      results: [result("a", { goodForm: true, effort: "easy" }), result("b", { effort: "hard" })],
    });
    const expected =
      XP_RULES.finishWorkout + XP_RULES.warmup + 2 * XP_RULES.perExercise + XP_RULES.perGoodForm + 2 * XP_RULES.perEffortRating + XP_RULES.allExercisesBonus + XP_RULES.cooldown;
    assert.equal(total, expected);
    assert.equal(breakdown.reduce((s, b) => s + b.xp, 0), total);
  });

  it("gives no completion or rating bonuses for skipped exercises", () => {
    const { total } = calculateXp({
      planId: "p",
      warmupDone: false,
      cooldownDone: false,
      results: [result("a"), result("b", { completed: false, goodForm: true, effort: "hard" })],
    });
    assert.equal(total, XP_RULES.perExercise);
  });

  it("requires actual practice before crediting the warm-up or cool-down", () => {
    const input = { planId: "p", warmupDone: true, cooldownDone: true };
    for (const results of [[], [result("a", { completed: false, reflection: "again", effort: "easy" })]]) {
      const score = calculateXp({ ...input, results });
      assert.equal(score.total, 0);
      assert.deepEqual(score.breakdown, []);
      assert.equal(score.finished, false);
    }
  });

  it("gives the same credit for every honest reflection regardless of version or effort", () => {
    for (const reflection of ["got-it", "practising", "again"] as const) {
      for (const version of ["normal", "easier", "harder"] as const) {
        const score = calculateXp({
          planId: "p", stoppedEarly: true, warmupDone: false, cooldownDone: false,
          results: [result("a", { reflection, version, effort: version === "harder" ? "easy" : "hard" })],
        });
        assert.equal(score.total, XP_RULES.perExercise + XP_RULES.perGoodForm + XP_RULES.perEffortRating);
        assert.equal(score.finished, false);
      }
    }
  });
});

it("distinguishes rowing, carries and squats from other moves and uses control for custom exercises", () => {
  for (const id of ["db-goblet-squat", "kb-goblet-squat", "step-up"]) assert.equal(patchFor(id), "quiet-feet");
  for (const id of ["push-up-hold", "dead-bug", "glute-bridge"]) assert.equal(patchFor(id), "strong-line");
  for (const id of ["farmers-walk", "suitcase-carry", "kb-halo"]) assert.equal(patchFor(id), "steady-balance");
  assert.equal(patchFor("row-sprint"), "smooth-strokes");
  for (const id of ["band-row", "bench-row", "custom-row"]) assert.equal(patchFor(id), "smooth-control");
});

describe("levelFor", () => {
  it("maps XP onto levels and progress towards the next one", () => {
    assert.equal(levelFor(0).level, 1);
    const l2 = levelFor(LEVELS[1].minXp);
    assert.equal(l2.level, 2);
    assert.equal(l2.xpIntoLevel, 0);
    const mid = levelFor(LEVELS[1].minXp + (LEVELS[2].minXp - LEVELS[1].minXp) / 2);
    assert.equal(mid.progress, 0.5);
  });

  it("caps at the top level", () => {
    const top = levelFor(LEVELS.at(-1)!.minXp + 10_000);
    assert.equal(top.level, LEVELS.length);
    assert.equal(top.nextLevel, null);
    assert.equal(top.progress, 1);
  });
});

describe("weekly streaks", () => {
  it("uses Monday as the start of the week", () => {
    assert.equal(weekStart("2026-12-14"), "2026-12-14"); // Monday
    assert.equal(weekStart("2026-12-20"), "2026-12-14"); // Sunday
    assert.equal(weekStart("2027-01-01"), "2026-12-28"); // across a year boundary
  });

  it("counts consecutive weeks that hit the goal, without breaking on an unfinished current week", () => {
    const dates = ["2026-11-30", "2026-12-02", "2026-12-07", "2026-12-09", "2026-12-15"];
    const s = calculateStreak(dates, "2026-12-16", 2);
    assert.equal(s.current, 2);
    assert.equal(s.thisWeek, 1);
    assert.equal(s.best, 2);
  });

  it("includes the current week once its goal is met", () => {
    const s = calculateStreak(["2026-12-07", "2026-12-08", "2026-12-14", "2026-12-16"], "2026-12-16", 2);
    assert.equal(s.current, 2);
  });

  it("counts a local date only once, including in past weeks", () => {
    const dates = ["2026-12-07", "2026-12-07", "2026-12-14", "2026-12-14"];
    assert.deepEqual(calculateStreak(dates, "2026-12-16", 2), { current: 0, best: 0, thisWeek: 1, goal: 2 });
  });

  it("resets after a missed week but remembers the best run", () => {
    const dates = ["2026-11-02", "2026-11-03", "2026-11-09", "2026-11-10", "2026-11-16", "2026-11-17", "2026-12-07", "2026-12-08"];
    const s = calculateStreak(dates, "2026-12-16", 2);
    assert.equal(s.current, 1);
    assert.equal(s.best, 3);
    assert.equal(calculateStreak(dates, "2026-12-23", 2).current, 0);
  });
});

describe("badges", () => {
  const session = (over: Partial<SessionSummary> = {}): SessionSummary => ({
    planId: "gym-basics",
    localDate: "2026-12-15",
    finished: true,
    exercisesTotal: 5,
    exercisesCompleted: 5,
    goodFormCount: 5,
    ratedCount: 5,
    warmupDone: true,
    cooldownDone: true,
    ...over,
  });

  it("awards first-workout, form and full-workout badges from a single great session", () => {
    const ids = earnedBadgeIds(buildBadgeStats([session()], 0));
    assert.deepEqual(ids.sort(), ["first-steps", "form-focus", "full-house"]);
  });

  it("retains reflections but not workout badges when stopping after the last exercise", () => {
    const stopped = session({ planId: "row-and-core", finished: false });
    const stats = buildBadgeStats(Array(5).fill(stopped), 0);
    assert.equal(stats.totalGoodForm, 25);
    assert.equal(stats.totalWorkouts, 0);
    assert.equal(stats.distinctPlans, 0);
    assert.deepEqual(earnedBadgeIds(stats), []);
  });

  it("can award cumulative practice badges but not historical completion badges on an early stop", () => {
    const stats = buildBadgeStats([...Array(9).fill(session()), session({ finished: false })], 2);
    assert.deepEqual(earnedBadgeIds(stats, false), ["form-hero", "on-a-roll"]);
  });

  it("awards plan, explorer and streak badges from history", () => {
    const plans = ["gym-basics", "row-and-core", "bike-and-balance", "light-weights-form", "kettlebell-skills", "power-play"];
    const sessions = [...plans, "row-and-core", "row-and-core"].map((planId) => session({ planId, goodFormCount: 0 }));
    const ids = earnedBadgeIds(buildBadgeStats(sessions, 4));
    for (const id of ["explorer", "row-pro", "high-five", "honest-coach", "on-a-roll", "month-of-moves"]) assert.ok(ids.includes(id), id);
    assert.ok(!ids.includes("form-focus"));
    assert.ok(!ids.includes("bell-ringer"));
  });

  it("has unique badge ids", () => {
    assert.equal(new Set(BADGES.map((b) => b.id)).size, BADGES.length);
  });
});
