import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { ValidationError } from "../src/content.ts";
import { CONTENT_DIR } from "../src/server.ts";
import { Store, loadSeedContent } from "../src/store.ts";
// @ts-expect-error plain browser JS module without type declarations
import { ILLUSTRATION_KEYS } from "../public/js/figures.js";

const seed = loadSeedContent(CONTENT_DIR);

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
    assert.ok(history[0].exercises.every((e) => (e as { goodForm: boolean }).goodForm));

    const second = store.recordSession(kid.id, workout(), now);
    assert.equal(second.newBadges.length, 0, "badges are only awarded once");
    assert.equal(second.totalXp, res.xpEarned * 2);
    assert.equal(second.streak.current, 1);
  });

  it("stores skipped exercises without form or effort", () => {
    const kid = store.addKid("Kid A", 11);
    const input = workout("row-and-core");
    input.results = [{ exerciseId: "dead-bug", completed: false, goodForm: true, effort: "hard" }];
    store.recordSession(kid.id, input, now);
    const [ex] = store.history(kid.id)[0].exercises as { completed: boolean; goodForm: boolean; effort: string | null }[];
    assert.deepEqual([ex.completed, ex.goodForm, ex.effort], [false, false, null]);
  });

  it("rejects unknown plans and exercises", () => {
    const kid = store.addKid("Kid A", 11);
    assert.throws(() => store.recordSession(kid.id, workout("gym-basics", { planId: "nope" }), now));
    assert.throws(() => store.recordSession(kid.id, workout("gym-basics", { results: [{ exerciseId: "nope" }] }), now), ValidationError);
  });

  it("keeps parent edits across restarts and can reset to the starter version", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kids-gym-"));
    const file = path.join(dir, "db.sqlite");
    try {
      const s1 = new Store({ file, seed });
      const plan = s1.getPlan("gym-basics");
      s1.savePlan({ ...plan, name: "Our Basics", items: plan.items.slice(0, 2) });
      s1.close();

      const s2 = new Store({ file, seed });
      assert.equal(s2.getPlan("gym-basics").name, "Our Basics");
      assert.equal(s2.getPlan("gym-basics").items.length, 2);
      s2.resetToSeed("plan", "gym-basics");
      assert.equal(s2.getPlan("gym-basics").name, "Gym Basics");
      s2.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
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
  });
});
