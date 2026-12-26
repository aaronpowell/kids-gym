import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, it, type TestContext } from "node:test";
import { ValidationError, type Exercise, type Plan } from "../src/content.ts";
import { XP_RULES } from "../src/game.ts";
import { CONTENT_DIR } from "../src/server.ts";
import { AttemptConflictError, Store, loadSeedContent } from "../src/store.ts";
// @ts-expect-error plain browser JS module without type declarations
import { ILLUSTRATION_KEYS } from "../public/js/figures.js";

const seed = loadSeedContent(CONTENT_DIR);

function attempt(plan: Plan, attemptId = "a".repeat(32)) {
  return {
    planId: plan.id,
    attemptId,
    stoppedEarly: false,
    warmupDone: true,
    cooldownDone: true,
    results: plan.items.map(({ exerciseId, sets }) => ({
      exerciseId, completed: true, setsDone: sets, practised: true, version: "easier", effort: "hard", reflection: "again",
    })),
  };
}

function fileDatabase(t: TestContext) {
  const file = `.kids-gym-test-${randomUUID()}.sqlite`;
  const stores: Store[] = [];
  t.after(() => {
    for (const store of stores) if (store.db.isOpen) store.close();
    for (const suffix of ["", "-shm", "-wal", "-journal"]) fs.rmSync(file + suffix, { force: true });
  });
  return {
    file,
    open() {
      const store = new Store({ file, seed });
      stores.push(store);
      return store;
    },
  };
}

describe("seed content", () => {
  it("has six plans whose exercises all exist", () => {
    assert.equal(seed.plans.length, 6);
    const ids = new Set(seed.exercises.map((e) => e.id));
    for (const plan of seed.plans) for (const item of plan.items) assert.ok(ids.has(item.exerciseId), `${plan.id} -> ${item.exerciseId}`);
  });

  it("is technique-first: every exercise has 2-3 cues, an easier and a harder version, and a known illustration", () => {
    for (const e of seed.exercises) {
      assert.ok(e.cues.length >= 2 && e.cues.length <= 3, `${e.id} cues`);
      assert.ok(e.easier.name && e.easier.how, `${e.id} easier`);
      assert.ok(e.harder.name && e.harder.how, `${e.id} harder`);
      assert.ok((ILLUSTRATION_KEYS as string[]).includes(e.illustration), `${e.id} illustration ${e.illustration}`);
    }
  });

  it("keeps rep counts in the 5-15 range and never uses weight plates or bars", () => {
    for (const plan of seed.plans) {
      for (const item of plan.items) if (item.mode === "reps") assert.ok(item.reps! >= 5 && item.reps! <= 15, `${plan.id}/${item.exerciseId}`);
    }
    const text = JSON.stringify(seed).toLowerCase();
    assert.ok(!/plate|barbell|dumbbell bar/.test(text));
  });

  it("only makes kettlebell swings an optional progression", () => {
    const swing = seed.plans.flatMap((p) => p.items).filter((i) => i.exerciseId === "kb-swing");
    assert.ok(swing.length > 0);
    assert.ok(swing.every((i) => i.optional));
  });
});

describe("Store", () => {
  let store: Store;
  const now = new Date("2026-12-15T09:00:00");

  beforeEach(() => {
    store = new Store({ file: ":memory:", seed, weeklyGoal: 2 });
  });
  afterEach(() => store.close());

  const workout = (planId = "gym-basics", over: Record<string, unknown> = {}) => {
    const plan = seed.plans.find((p) => p.id === planId)!;
    return {
      planId,
      warmupDone: true,
      cooldownDone: true,
      results: plan.items.map((i) => ({ exerciseId: i.exerciseId, completed: true, goodForm: true, effort: "just-right" })),
      ...over,
    };
  };

  it("adds kids from config without duplicating them", () => {
    store.ensureKids([{ name: "Kid A", age: 11 }, { name: "Kid B", age: null }]);
    store.ensureKids([{ name: "kid a", age: 12 }]);
    const kids = store.listKids();
    assert.equal(kids.length, 2);
    assert.equal(kids[0].age, 12);
  });

  it("records a session with XP, level, streak and new badges, then persists it in history", () => {
    const kid = store.addKid("Kid A", 11);
    const res = store.recordSession(kid.id, workout(), now);
    assert.ok(res.xpEarned > 0);
    assert.equal(res.totalXp, res.xpEarned);
    assert.equal(res.streak.thisWeek, 1);
    assert.deepEqual(res.newBadges.map((b) => b.id).sort(), ["first-steps", "form-focus", "full-house"]);

    const history = store.history(kid.id);
    assert.equal(history.length, 1);
    assert.equal(history[0].exercises.length, 6);
    assert.ok(history[0].exercises.every((e) => e.goodForm && e.reflection === "got-it"));

    const second = store.recordSession(kid.id, workout(), now);
    assert.equal(second.newBadges.length, 0, "badges are only awarded once");
    assert.equal(second.totalXp, res.xpEarned * 2);
    assert.equal(second.streak.thisWeek, 1);
    assert.equal(second.streak.current, 0);
  });

  it("accepts v0.1 results in a resumed attempt with newer results", () => {
    const kid = store.addKid("Kid A", 11);
    const plan = store.getPlan("gym-basics");
    const input = attempt(plan);
    const results = [workout().results[0], ...input.results.slice(1)];
    const saved = store.recordSession(kid.id, { ...input, results }, now);
    assert.equal(saved.finished, true);
    const [first, second] = store.history(kid.id)[0].exercises;
    assert.deepEqual([first.goodForm, first.reflection, first.setsDone], [true, "got-it", plan.items[0].sets]);
    assert.equal(second.reflection, "again");
  });

  it("gives no credit for empty, all-skipped or optional-only runs even with a warm-up and cool-down", () => {
    const kid = store.addKid("Kid A", 11);
    const input = workout("row-and-core");
    const plan = store.getPlan("gym-basics");
    const optional = store.savePlan({ ...plan, id: "optional", items: [{ ...plan.items[0], optional: true }] });
    const skipped = input.results.map((r) => ({ ...r, completed: false }));
    for (const body of [attempt(optional), { ...input, results: [] }, { ...input, results: skipped }]) {
      const saved = store.recordSession(kid.id, body, now);
      assert.equal(saved.finished, false);
      assert.equal(saved.xpEarned, 0);
      assert.equal(saved.streak.thisWeek, 0);
      assert.deepEqual(saved.patches, []);
      assert.deepEqual(saved.newBadges, []);
    }
    const progress = store.getProgress(kid.id, now);
    assert.equal(progress.stats.totalWorkouts, 0);
    assert.equal(progress.stats.totalGoodForm, 0);
    const [ex] = progress.recent[0].exercises;
    assert.deepEqual([ex.completed, ex.goodForm, ex.reflection, ex.effort, ex.practised], [false, false, null, null, false]);
  });

  it("uses the plan's optional positions, not submitted flags, for all rewards and counts", () => {
    const base = store.getPlan("gym-basics");
    const plan = store.savePlan({ ...base, items: [base.items[0], { ...base.items.at(-1), optional: true }, base.items[1]] });
    const input = attempt(plan);
    const saves = [true, false].map((takeBonus) => {
      const kid = store.addKid(`Kid ${takeBonus}`, 11);
      const results = input.results.map((r, i) => ({
        ...r, optional: i !== 1,
        ...(i === 1 && !takeBonus ? { completed: false, setsDone: 0, practised: false } : {}),
      }));
      const saved = store.recordSession(kid.id, { ...input, results }, now);
      const { recent: [session], stats } = store.getProgress(kid.id, now);
      assert.equal(session.exercises[1].completed, takeBonus, "history keeps the actual choice");
      assert.deepEqual([session.exercisesTotal, session.exercisesCompleted, session.ratedCount, stats.totalGoodForm], [2, 2, 2, 2]);
      assert.equal(saved.finished, true);
      assert.deepEqual(saved.patches.map((p) => p.id), ["quiet-feet", "strong-line"]);
      assert.deepEqual(saved.newBadges.map((b) => b.id), ["first-steps", "form-focus", "full-house"]);
      return saved;
    });
    assert.equal(saves[0].xpEarned, saves[1].xpEarned);
    assert.deepEqual(saves[0].breakdown, saves[1].breakdown);
  });

  it("retains interrupted sets and confirmed practice before one set, without treating either as completion", () => {
    const kid = store.addKid("Kid A", 11);
    const input = attempt(store.getPlan("row-and-core"));
    for (const setsDone of [1, 0]) {
      const first = { ...input.results[0], completed: false, setsDone, practised: !setsDone, reflection: null, effort: null };
      const date = new Date(2026, 11, 16 - setsDone, 9);
      const saved = store.recordSession(kid.id, {
        ...input, attemptId: String(setsDone).repeat(32), stoppedEarly: true, results: [first],
      }, date);
      assert.equal(saved.finished, false);
      assert.deepEqual(saved.patches, []);
      assert.deepEqual(saved.newBadges, []);
      const [session] = store.history(kid.id);
      assert.equal(session.finished, false);
      assert.equal(session.exercisesTotal, input.results.length);
      const [ex] = session.exercises;
      assert.deepEqual([ex.completed, ex.practised, ex.setsDone, ex.version], [false, true, setsDone, "easier"]);
    }
    const p = store.getProgress(kid.id, new Date(2026, 11, 16, 9));
    assert.equal(p.streak.thisWeek, 2);
    assert.equal(p.stats.totalWorkouts, 0);
  });

  it("does not finish a shortened plan or a claimed completion missing a required set", () => {
    const kid = store.addKid("Kid A", 11);
    const plan = store.getPlan("row-and-core");
    const input = attempt(plan);
    const prefix = store.recordSession(kid.id, { ...input, results: input.results.slice(0, 1) }, now);
    assert.equal(prefix.finished, false);
    assert.deepEqual(prefix.patches.map((p) => p.id), ["smooth-strokes"]);
    assert.equal(store.history(kid.id)[0].exercisesTotal, plan.items.length);
    const results = input.results.map((r, i) => i === 0 ? { ...r, setsDone: 1 } : r);
    const short = store.recordSession(kid.id, { ...input, attemptId: "b".repeat(32), results }, now);
    assert.equal(short.finished, false);
    assert.equal(store.history(kid.id)[0].exercises[0].completed, false);
    assert.equal(store.history(kid.id)[0].exercises[0].setsDone, 1);
    assert.deepEqual(short.newBadges, []);
  });

  it("keeps patches unique in plan order even on a stop after the final exercise and preserves first-earned dates", () => {
    const kid = store.addKid("Kid A", 11);
    const input = attempt(store.getPlan("gym-basics"));
    const first = store.recordSession(kid.id, { ...input, stoppedEarly: true }, now);
    assert.equal(first.finished, false);
    assert.deepEqual(first.newBadges, []);
    const perMove = XP_RULES.perExercise + XP_RULES.perEffortRating + XP_RULES.perGoodForm;
    assert.equal(first.xpEarned, XP_RULES.warmup + input.results.length * perMove + XP_RULES.cooldown);
    assert.deepEqual(first.patches.map((p) => p.id), ["quiet-feet", "strong-line", "smooth-control", "pedal-circles"]);
    const later = new Date(2026, 11, 16, 9);
    const second = store.recordSession(kid.id, attempt(store.getPlan("row-and-core"), "b".repeat(32)), later);
    assert.deepEqual(second.patches.map((p) => p.id), ["smooth-strokes", "strong-line"]);
    assert.deepEqual(second.patches[1], first.patches[1]);
    const progress = store.getProgress(kid.id, later);
    assert.equal(progress.stats.totalWorkouts, 1);
    assert.deepEqual(progress.patches, [second.patches[0], ...first.patches]);
    assert.equal(progress.patches[0].earnedAt, later.toISOString());
  });

  it("rejects extra, misplaced or duplicate results unless the saved plan calls for repeated moves", () => {
    const kid = store.addKid("Kid A", 11);
    assert.throws(() => store.recordSession(kid.id, workout("gym-basics", { planId: "nope" }), now));
    const plan = store.getPlan("gym-basics");
    const input = attempt(plan);
    const [first, second] = input.results;
    for (const results of [[{ ...first, exerciseId: "nope" }], [second], [first, first], [...input.results, first]]) {
      assert.throws(() => store.recordSession(kid.id, { ...input, results }, now), ValidationError);
    }
    assert.deepEqual(store.history(kid.id), []);
    store.savePlan({ ...plan, items: [plan.items[0], plan.items[0]] });
    const repeat = store.recordSession(kid.id, { ...input, results: [first, first] }, now);
    assert.equal(repeat.finished, true);
    assert.equal(repeat.patches.length, 1);
  });

  it("replays the exact receipt per kid after more practice, a restart and plan edits or deletion", (t) => {
    const db = fileDatabase(t);
    const s1 = db.open();
    const kid = s1.addKid("Kid A", 11);
    const other = s1.addKid("Kid B", 9);
    const plan = s1.getPlan("gym-basics");
    const input = attempt(plan);
    const receipt = s1.recordSession(kid.id, input, now);
    assert.notEqual(s1.recordSession(other.id, input, now).sessionId, receipt.sessionId);
    s1.recordSession(kid.id, attempt(plan, "b".repeat(32)), now);
    s1.savePlan({ ...plan, name: "Our Basics", items: plan.items.slice(0, 2) });
    s1.close();

    const s2 = db.open();
    assert.equal(s2.getPlan(plan.id).name, "Our Basics");
    assert.equal(s2.getPlan(plan.id).items.length, 2);
    assert.deepEqual(s2.recordSession(kid.id, input), receipt);
    s2.deletePlan(plan.id);
    assert.deepEqual(s2.recordSession(kid.id, input), receipt);
    assert.throws(() => s2.recordSession(kid.id, { ...input, stoppedEarly: true }), AttemptConflictError);
    assert.equal(s2.history(kid.id).length, 2);
    assert.equal(s2.getProgress(kid.id).level.xp, 2 * receipt.xpEarned);
    s2.resetToSeed("plan", plan.id);
    assert.equal(s2.getPlan(plan.id).name, "Gym Basics");
  });

  it("validates plan edits", () => {
    const plan = store.getPlan("gym-basics");
    assert.throws(() => store.savePlan({ ...plan, items: [] }), ValidationError);
    assert.throws(() => store.savePlan({ ...plan, items: [{ exerciseId: "missing", mode: "reps", sets: 1, reps: 10 }] }), ValidationError);
    assert.throws(() => store.savePlan({ ...plan, items: [{ exerciseId: "plank", mode: "reps", sets: 1, reps: 100 }] }), ValidationError);
  });

  it("will not delete an exercise that a plan still uses", () => {
    assert.throws(() => store.deleteExercise("plank"), /Used by/);
  });

  it("deleting a kid removes their history", () => {
    const kid = store.addKid("Kid A", 11);
    store.recordSession(kid.id, workout(), now);
    store.deleteKid(kid.id);
    assert.equal((store.db.prepare("SELECT COUNT(*) AS n FROM sessions").get() as { n: number }).n, 0);
    assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM kid_patches").get()!.n, 0);
  });
});

describe("database upgrades", () => {
  function oldExercise(id: string): Exercise {
    const exercise = seed.exercises.find((e) => e.id === id)!;
    const { name, how } = exercise.easier;
    return { ...exercise, easier: { name, how } };
  }

  // Build the unversioned production schema independently of Store.migrate().
  function writeV01(file: string, exercises: Exercise[], plans: Plan[]) {
    const db = new DatabaseSync(file);
    try {
      db.exec(`
        CREATE TABLE kids (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
          age INTEGER, avatar TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE exercises (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE plans (id TEXT PRIMARY KEY, data TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 100, updated_at TEXT NOT NULL);
        CREATE TABLE sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, kid_id INTEGER NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
          plan_id TEXT NOT NULL, plan_name TEXT NOT NULL, completed_at TEXT NOT NULL, local_date TEXT NOT NULL, xp INTEGER NOT NULL,
          exercises_total INTEGER NOT NULL, exercises_completed INTEGER NOT NULL, good_form_count INTEGER NOT NULL,
          rated_count INTEGER NOT NULL, warmup_done INTEGER NOT NULL, cooldown_done INTEGER NOT NULL);
        CREATE INDEX sessions_kid ON sessions(kid_id, completed_at);
        CREATE TABLE session_exercises (session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
          position INTEGER NOT NULL, exercise_id TEXT NOT NULL, exercise_name TEXT NOT NULL, completed INTEGER NOT NULL,
          good_form INTEGER NOT NULL, effort TEXT, PRIMARY KEY (session_id, position));
        CREATE TABLE kid_badges (kid_id INTEGER NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
          badge_id TEXT NOT NULL, earned_at TEXT NOT NULL, PRIMARY KEY (kid_id, badge_id));

        INSERT INTO kids VALUES (7, 'Kid A', 10, '🐬', '2026-08-01T09:00:00.000Z');
        INSERT INTO sessions VALUES (42, 7, 'gone', 'An old plan', '2026-08-01T10:00:00.000Z', '2026-08-01', 117, 1, 1, 1, 1, 1, 1);
        INSERT INTO session_exercises VALUES (42, 0, 'old-move', 'An old move', 1, 1, 'easy');
        INSERT INTO kid_badges VALUES (7, 'month-of-moves', '2026-08-01T10:00:00.000Z');
      `);
      for (const e of exercises) db.prepare("INSERT INTO exercises VALUES (?, ?, 'original')").run(e.id, JSON.stringify(e));
      for (const p of plans) db.prepare("INSERT INTO plans VALUES (?, ?, 21, 'original')").run(p.id, JSON.stringify(p));
    } finally {
      db.close();
    }
  }

  it("preserves profiles, history, earned progress and parent content and backfills matching targets just once", (t) => {
    const db = fileDatabase(t);
    const row = { ...oldExercise("row-intervals"), summary: "Our family's rowing reminders" };
    const move = { ...oldExercise("bench-row"), id: "our-row", name: "Our move" };
    const edited = { ...seed.plans[0], name: "Our Basics" };
    const custom = { ...edited, id: "family", items: [{ ...edited.items[0], exerciseId: move.id }] };
    writeV01(db.file, [row, oldExercise("bench-row"), oldExercise("mini-circuit"), move], [edited, custom]);

    const s1 = db.open();
    const progress = s1.getProgress(7);
    assert.deepEqual({ ...progress.kid }, { id: 7, name: "Kid A", age: 10, avatar: "🐬", kit: null, appearance: null });
    assert.equal(progress.level.xp, 117);
    assert.equal(progress.stats.totalGoodForm, 1);
    assert.equal(progress.badges.find((b) => b.id === "month-of-moves")!.earnedAt, "2026-08-01T10:00:00.000Z");
    const [old] = progress.recent;
    assert.deepEqual([old.id, old.planName, old.finished, old.xp], [42, "An old plan", true, 117]);
    const [ex] = old.exercises;
    assert.deepEqual([ex.name, ex.goodForm, ex.reflection, ex.effort], ["An old move", true, "got-it", "easy"]);
    assert.equal(ex.setsDone, null, "unknown historical set counts are not invented");
    assert.deepEqual(progress.patches, []);
    assert.deepEqual(s1.getPlan(edited.id), edited);
    assert.deepEqual(s1.getPlan(custom.id), custom);
    assert.deepEqual(s1.getExercise(move.id), move);
    assert.deepEqual(s1.getExercise(row.id), { ...row, easier: { ...row.easier, seconds: 20 } });
    assert.equal(s1.getExercise("bench-row").easier.perSide, false);
    assert.equal(s1.getExercise("mini-circuit").easier.reps, 3);
    s1.saveExercise(row);
    s1.setKit(7, "berry");
    const receipt = s1.recordSession(7, attempt(custom), new Date("2026-12-16T09:00:00"));
    assert.deepEqual(receipt.patches.map((p) => p.id), ["smooth-control"]);
    s1.close();

    const s2 = db.open();
    assert.deepEqual(s2.getExercise(row.id), row, "a parent-cleared target must not come back on startup");
    assert.deepEqual({ ...s2.getKid(7) }, { ...progress.kid, kit: "berry" });
    assert.equal(s2.getProgress(7).level.xp, 117 + receipt.xpEarned);
    assert.deepEqual(s2.recordSession(7, attempt(custom)), receipt);
    assert.deepEqual(s2.history(7)[1], old);
    assert.deepEqual(s2.db.prepare("PRAGMA foreign_key_check").all(), []);
  });

  it("upgrades a kit-only preview, preserving its jersey, workout receipt and parent edits across restarts", (t) => {
    const db = fileDatabase(t);
    const before = db.open();
    const kid = before.addKid("Kid A", 9);
    before.setKit(kid.id, "berry");
    const plan = before.savePlan({ ...seed.plans[0], name: "Morning practice" });
    const input = attempt(plan);
    const receipt = before.recordSession(kid.id, input);
    before.db.exec("ALTER TABLE kids DROP COLUMN appearance; PRAGMA user_version = 2;");
    before.close();

    const upgraded = db.open();
    assert.deepEqual(upgraded.getKid(kid.id), { ...kid, kit: "berry", appearance: null });
    assert.deepEqual(upgraded.getPlan(plan.id), plan);
    const appearance = {
      skinTone: "deep", hairstyle: "sweep", hairColour: "blond", eyeColour: "green",
      shortsColour: "gold", glasses: "round", headband: "none",
    };
    upgraded.setAppearance(kid.id, { ...appearance, kit: "mint" });
    upgraded.close();

    const reopened = db.open();
    assert.deepEqual(reopened.getKid(kid.id), { ...kid, kit: "mint", appearance });
    assert.deepEqual(reopened.recordSession(kid.id, input), receipt);
    assert.equal(reopened.history(kid.id).length, 1);
  });

  it("does not overwrite an edited variation name, instructions or existing target", (t) => {
    const db = fileDatabase(t);
    const edited = ["row-intervals", "bench-row", "mini-circuit"].map(oldExercise);
    edited[0].easier.name = "Our row";
    edited[1].easier.how = "Our own instructions";
    edited[2].easier.reps = 4;
    writeV01(db.file, edited, []);
    const store = db.open();
    for (const ex of edited) assert.deepEqual(store.getExercise(ex.id), ex);
  });

  it("keeps a v0.1 finish with a skipped bonus without regrading its XP or inventing a full house", (t) => {
    const db = fileDatabase(t);
    writeV01(db.file, [], []);
    const old = new DatabaseSync(db.file);
    try {
      old.exec(`
        UPDATE sessions SET exercises_total = 2 WHERE id = 42;
        INSERT INTO session_exercises VALUES (42, 1, 'kb-swing', 'Kettlebell Swing', 0, 0, NULL);
      `);
    } finally {
      old.close();
    }
    const { recent: [session], stats, level } = db.open().getProgress(7);
    assert.equal(session.finished, true);
    assert.equal(session.exercises[1].completed, false);
    assert.equal(stats.totalWorkouts, 1);
    assert.equal(stats.fullWorkouts, 0);
    assert.equal(level.xp, 117);
  });
});
