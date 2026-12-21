import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import presets from "../public/athlete-presets.json" with { type: "json" };
import type { KidSeed } from "./config.ts";
import { ValidationError, validateExercise, validatePlan, type Exercise, type Plan } from "./content.ts";
import {
  BADGES,
  PATCHES,
  buildBadgeStats,
  calculateStreak,
  calculateXp,
  earnedBadgeIds,
  levelFor,
  patchFor,
  publicBadge,
  toLocalDate,
  type ExerciseResult,
  type ExerciseVersion,
  type PatchId,
  type Reflection,
  type SessionSummary,
  type WorkoutInput,
} from "./game.ts";

export interface SeedContent {
  exercises: Exercise[];
  plans: Plan[];
}

type Athlete = { [K in keyof typeof presets]: keyof typeof presets[K] };

export interface Kid {
  id: number;
  name: string;
  age: number | null;
  avatar: string;
  kit: Athlete["kit"] | null;
  appearance: Omit<Athlete, "kit"> | null;
}

type KidRow = Omit<Kid, "appearance"> & { appearance: string | null };

function readKid({ appearance, ...kid }: KidRow): Kid {
  return { ...kid, appearance: appearance === null ? null : JSON.parse(appearance) };
}

function validateAthlete(input: unknown): asserts input is Athlete {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length !== Object.keys(presets).length) {
    throw new ValidationError("Choose one option for each athlete feature");
  }
  for (const [field, choices] of Object.entries(presets)) {
    const value = (input as Record<string, unknown>)[field];
    if (typeof value !== "string" || !Object.hasOwn(choices, value)) throw new ValidationError(`Invalid ${field}`);
  }
}

type SessionRow = Omit<SessionSummary, "warmupDone" | "cooldownDone" | "finished"> & {
  id: number;
  planName: string;
  completedAt: string;
  xp: number;
  warmupDone: number;
  cooldownDone: number;
  finished: number;
};

type ExerciseRow = {
  exerciseId: string;
  name: string;
  completed: number;
  goodForm: number;
  effort: ExerciseResult["effort"];
  reflection: Reflection | null;
  setsDone: number | null;
  practised: number;
  version: ExerciseVersion | null;
};

const AVATARS = ["🦊", "🐯", "🐼", "🦁", "🐨", "🐸", "🦖", "🐙", "🦄", "🐳"];

export class NotFoundError extends Error {}
export class AttemptConflictError extends Error {}

export function loadSeedContent(contentDir: string): SeedContent {
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(contentDir, file), "utf8"));
  const exercises = (read("exercises.json") as unknown[]).map(validateExercise);
  const ids = new Set(exercises.map((e) => e.id));
  const plans = (read("plans.json") as unknown[]).map((p) => validatePlan(p, ids));
  return { exercises, plans };
}

export class Store {
  readonly db: DatabaseSync;
  readonly weeklyGoal: number;
  private readonly seed: SeedContent;

  constructor(opts: { file: string; seed: SeedContent; weeklyGoal?: number }) {
    if (opts.file !== ":memory:") fs.mkdirSync(path.dirname(opts.file), { recursive: true });
    this.db = new DatabaseSync(opts.file);
    this.seed = opts.seed;
    this.weeklyGoal = opts.weeklyGoal ?? 2;
    try {
      this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
      this.transaction(() => {
        this.migrate();
        this.applySeed();
      });
    } catch (err) {
      this.db.close();
      throw err;
    }
  }

  close() {
    this.db.close();
  }

  private transaction<T>(run: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = run();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  private migrate() {
    const version = Number(this.db.prepare("PRAGMA user_version").get()!.user_version);
    if (version > 3) throw new Error("This database needs a newer version of kids-gym");
    if (version < 2) this.migrateWorkouts();
    if (version < 3) {
      this.db.exec(`
        ALTER TABLE kids ADD COLUMN appearance TEXT;
        PRAGMA user_version = 3;
      `);
    }
  }

  private migrateWorkouts() {
    // v0.1 didn't set user_version. Fresh installs follow the same upgrade path.
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS kids (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        age INTEGER,
        avatar TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS exercises (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS plans (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        sort INTEGER NOT NULL DEFAULT 100,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kid_id INTEGER NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
        plan_id TEXT NOT NULL,
        plan_name TEXT NOT NULL,
        completed_at TEXT NOT NULL,
        local_date TEXT NOT NULL,
        xp INTEGER NOT NULL,
        exercises_total INTEGER NOT NULL,
        exercises_completed INTEGER NOT NULL,
        good_form_count INTEGER NOT NULL,
        rated_count INTEGER NOT NULL,
        warmup_done INTEGER NOT NULL,
        cooldown_done INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_kid ON sessions(kid_id, completed_at);
      CREATE TABLE IF NOT EXISTS session_exercises (
        session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        exercise_id TEXT NOT NULL,
        exercise_name TEXT NOT NULL,
        completed INTEGER NOT NULL,
        good_form INTEGER NOT NULL,
        effort TEXT,
        PRIMARY KEY (session_id, position)
      );
      CREATE TABLE IF NOT EXISTS kid_badges (
        kid_id INTEGER NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
        badge_id TEXT NOT NULL,
        earned_at TEXT NOT NULL,
        PRIMARY KEY (kid_id, badge_id)
      );

      ALTER TABLE kids ADD COLUMN kit TEXT;
      ALTER TABLE sessions ADD COLUMN finished INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sessions ADD COLUMN practised INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sessions ADD COLUMN attempt_id TEXT;
      ALTER TABLE sessions ADD COLUMN receipt TEXT;
      CREATE UNIQUE INDEX sessions_attempt ON sessions(kid_id, attempt_id) WHERE attempt_id IS NOT NULL;
      -- v0.1 only saved at the finish, and included skipped bonuses in
      -- exercises_total. Keep the original credit for nonempty workouts.
      UPDATE sessions SET finished = exercises_completed > 0, practised = exercises_completed > 0;

      ALTER TABLE session_exercises ADD COLUMN reflection TEXT;
      ALTER TABLE session_exercises ADD COLUMN sets_done INTEGER;
      ALTER TABLE session_exercises ADD COLUMN practised INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE session_exercises ADD COLUMN version TEXT;
      UPDATE session_exercises SET practised = completed, reflection = CASE WHEN good_form THEN 'got-it' END;

      CREATE TABLE kid_patches (
        kid_id INTEGER NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
        patch_id TEXT NOT NULL,
        earned_at TEXT NOT NULL,
        PRIMARY KEY (kid_id, patch_id)
      );
      PRAGMA user_version = 2;
    `);

    // Only fill missing targets for unedited v0.1 variations. Parents may clear
    // them again, so this belongs in the migration, not the startup seed.
    const backfill = this.db.prepare(`
      UPDATE exercises SET data = json_insert(data, ?, json(?))
      WHERE id = ? AND json_extract(data, '$.easier.name') = ? AND json_extract(data, '$.easier.how') = ?
        AND json_type(data, ?) IS NULL
    `);
    for (const [id, field] of [["row-intervals", "seconds"], ["bench-row", "perSide"], ["mini-circuit", "reps"]] as const) {
      const variation = this.seed.exercises.find((e) => e.id === id)?.easier;
      if (!variation || variation[field] === undefined) continue;
      const key = `$.easier.${field}`;
      backfill.run(key, JSON.stringify(variation[field]), id, variation.name, variation.how, key);
    }
  }

  /** Inserts starter content that isn't in the DB yet; never overwrites parent edits. */
  private applySeed() {
    const now = new Date().toISOString();
    const insEx = this.db.prepare("INSERT OR IGNORE INTO exercises (id, data, updated_at) VALUES (?, ?, ?)");
    for (const e of this.seed.exercises) insEx.run(e.id, JSON.stringify(e), now);
    const insPlan = this.db.prepare("INSERT OR IGNORE INTO plans (id, data, sort, updated_at) VALUES (?, ?, ?, ?)");
    this.seed.plans.forEach((p, i) => insPlan.run(p.id, JSON.stringify(p), i + 1, now));
  }

  // ---------- kids ----------

  ensureKids(kids: KidSeed[]) {
    for (const kid of kids) {
      const existing = this.db.prepare("SELECT id FROM kids WHERE name = ?").get(kid.name) as { id: number } | undefined;
      if (existing) {
        if (kid.age !== null) this.db.prepare("UPDATE kids SET age = ? WHERE id = ?").run(kid.age, existing.id);
      } else {
        this.addKid(kid.name, kid.age);
      }
    }
  }

  listKids(): Kid[] {
    const rows = this.db.prepare("SELECT id, name, age, avatar, kit, appearance FROM kids ORDER BY id").all() as KidRow[];
    return rows.map(readKid);
  }

  getKid(id: number): Kid {
    const kid = this.db.prepare("SELECT id, name, age, avatar, kit, appearance FROM kids WHERE id = ?").get(id) as KidRow | undefined;
    if (!kid) throw new NotFoundError("Kid not found");
    return readKid(kid);
  }

  setKit(id: number, kit: unknown): Kid {
    const value = choice(kit, Object.keys(presets.kit), "kit");
    this.db.prepare("UPDATE kids SET kit = ? WHERE id = ?").run(value, id);
    return this.getKid(id);
  }

  setAppearance(id: number, input: unknown): Kid {
    validateAthlete(input);
    // Keep one source of truth for the jersey, including older kit-only clients.
    const { kit, ...appearance } = input;
    this.db.prepare("UPDATE kids SET kit = ?, appearance = ? WHERE id = ?").run(kit, JSON.stringify(appearance), id);
    return this.getKid(id);
  }

  addKid(name: string, age: number | null, avatar?: string): Kid {
    const clean = typeof name === "string" ? name.trim() : "";
    if (!clean || clean.length > 30) throw new ValidationError("Name must be 1-30 characters");
    if (age !== null && (!Number.isInteger(age) || age < 3 || age > 18)) throw new ValidationError("Age must be 3-18");
    if (this.db.prepare("SELECT 1 FROM kids WHERE name = ?").get(clean)) throw new ValidationError("That name is already used");
    const count = (this.db.prepare("SELECT COUNT(*) AS n FROM kids").get() as { n: number }).n;
    const pick = avatar && [...avatar].length <= 2 ? avatar : AVATARS[count % AVATARS.length];
    const res = this.db
      .prepare("INSERT INTO kids (name, age, avatar, created_at) VALUES (?, ?, ?, ?)")
      .run(clean, age, pick, new Date().toISOString());
    return this.getKid(Number(res.lastInsertRowid));
  }

  updateKid(id: number, patch: { name?: string; age?: number | null; avatar?: string }): Kid {
    const kid = this.getKid(id);
    const name = patch.name !== undefined ? String(patch.name).trim() : kid.name;
    if (!name || name.length > 30) throw new ValidationError("Name must be 1-30 characters");
    const age = patch.age !== undefined ? patch.age : kid.age;
    if (age !== null && (!Number.isInteger(age) || age < 3 || age > 18)) throw new ValidationError("Age must be 3-18");
    const avatar = patch.avatar && [...patch.avatar].length <= 2 ? patch.avatar : kid.avatar;
    try {
      this.db.prepare("UPDATE kids SET name = ?, age = ?, avatar = ? WHERE id = ?").run(name, age, avatar, id);
    } catch {
      throw new ValidationError("That name is already used");
    }
    return this.getKid(id);
  }

  deleteKid(id: number) {
    this.getKid(id);
    this.db.prepare("DELETE FROM kids WHERE id = ?").run(id);
  }

  // ---------- content ----------

  listExercises(): Exercise[] {
    return (this.db.prepare("SELECT data FROM exercises ORDER BY id").all() as { data: string }[]).map((r) => JSON.parse(r.data));
  }

  getExercise(id: string): Exercise {
    const row = this.db.prepare("SELECT data FROM exercises WHERE id = ?").get(id) as { data: string } | undefined;
    if (!row) throw new NotFoundError("Exercise not found");
    return JSON.parse(row.data);
  }

  saveExercise(input: unknown): Exercise {
    const exercise = validateExercise(input);
    this.db
      .prepare("INSERT INTO exercises (id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
      .run(exercise.id, JSON.stringify(exercise), new Date().toISOString());
    return exercise;
  }

  deleteExercise(id: string) {
    this.getExercise(id);
    const usedBy = this.listPlans().filter((p) => p.items.some((i) => i.exerciseId === id));
    if (usedBy.length) throw new ValidationError(`Used by: ${usedBy.map((p) => p.name).join(", ")}`);
    this.db.prepare("DELETE FROM exercises WHERE id = ?").run(id);
  }

  listPlans(): Plan[] {
    return (this.db.prepare("SELECT data FROM plans ORDER BY sort, id").all() as { data: string }[]).map((r) => JSON.parse(r.data));
  }

  getPlan(id: string): Plan {
    const row = this.db.prepare("SELECT data FROM plans WHERE id = ?").get(id) as { data: string } | undefined;
    if (!row) throw new NotFoundError("Plan not found");
    return JSON.parse(row.data);
  }

  /** A plan plus the full exercise details it references. */
  getPlanWithExercises(id: string) {
    const plan = this.getPlan(id);
    const exercises: Record<string, Exercise> = {};
    for (const { exerciseId } of plan.items) {
      if (!Object.hasOwn(exercises, exerciseId)) exercises[exerciseId] = this.getExercise(exerciseId);
    }
    return { plan, exercises };
  }

  savePlan(input: unknown): Plan {
    const ids = new Set(this.listExercises().map((e) => e.id));
    const plan = validatePlan(input, ids);
    const maxSort = (this.db.prepare("SELECT COALESCE(MAX(sort), 0) AS m FROM plans").get() as { m: number }).m;
    this.db
      .prepare("INSERT INTO plans (id, data, sort, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
      .run(plan.id, JSON.stringify(plan), maxSort + 1, new Date().toISOString());
    return plan;
  }

  deletePlan(id: string) {
    this.getPlan(id);
    this.db.prepare("DELETE FROM plans WHERE id = ?").run(id);
  }

  /** Restores a starter plan or exercise to its version-controlled seed content. */
  resetToSeed(kind: "plan" | "exercise", id: string) {
    if (kind === "plan") {
      const seed = this.seed.plans.find((p) => p.id === id);
      if (!seed) throw new NotFoundError("Not a starter plan");
      for (const item of seed.items) {
        if (!this.db.prepare("SELECT 1 FROM exercises WHERE id = ?").get(item.exerciseId)) {
          this.resetToSeed("exercise", item.exerciseId);
        }
      }
      const sort = this.seed.plans.indexOf(seed) + 1;
      this.db
        .prepare("INSERT INTO plans (id, data, sort, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
        .run(id, JSON.stringify(seed), sort, new Date().toISOString());
      return seed;
    }
    const seed = this.seed.exercises.find((e) => e.id === id);
    if (!seed) throw new NotFoundError("Not a starter exercise");
    return this.saveExercise(seed);
  }

  isSeed(kind: "plan" | "exercise", id: string): boolean {
    return kind === "plan" ? this.seed.plans.some((p) => p.id === id) : this.seed.exercises.some((e) => e.id === id);
  }

  // ---------- sessions & progress ----------

  recordSession(kidId: number, raw: unknown, now: Date = new Date()) {
    const input = parseWorkoutInput(raw);
    return this.transaction(() => {
      this.getKid(kidId);
      const { attemptId } = input;
      if (!attemptId) return this.saveSession(kidId, input, now);

      // Replay the original receipt before consulting the (possibly edited or
      // deleted) plan. Reusing a key for different work must not silently lose it.
      const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      const prior = this.db.prepare("SELECT receipt FROM sessions WHERE kid_id = ? AND attempt_id = ?").get(kidId, attemptId);
      if (prior) {
        const receipt = JSON.parse(String(prior.receipt)) as { hash: string; result: ReturnType<Store["saveSession"]> };
        if (receipt.hash !== hash) throw new AttemptConflictError("This attempt was already saved with different results");
        return receipt.result;
      }

      const result = this.saveSession(kidId, input, now);
      this.db.prepare("UPDATE sessions SET attempt_id = ?, receipt = ? WHERE id = ?")
        .run(attemptId, JSON.stringify({ hash, result }), result.sessionId);
      return result;
    });
  }

  private saveSession(kidId: number, input: WorkoutInput, now: Date) {
    const { plan, exercises } = this.getPlanWithExercises(input.planId);
    const results = resultsForPlan(plan, input.results);
    const required = results.filter((_, i) => !plan.items[i].optional);
    const score = calculateXp({ ...input, results: required });
    const xpBefore = this.totalXp(kidId);
    const timestamp = now.toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO sessions (kid_id, plan_id, plan_name, completed_at, local_date, xp, exercises_total, exercises_completed,
           good_form_count, rated_count, warmup_done, cooldown_done, finished, practised)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        kidId, plan.id, plan.name, timestamp, toLocalDate(now), score.total, required.length, score.completed.length,
        score.reflections, score.rated, Number(input.warmupDone), Number(input.cooldownDone), Number(score.finished), Number(score.practised),
      );
    const sessionId = Number(res.lastInsertRowid);
    const ins = this.db.prepare(
      `INSERT INTO session_exercises (session_id, position, exercise_id, exercise_name, completed, good_form, effort,
         reflection, sets_done, practised, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    results.forEach((r, i) =>
      ins.run(sessionId, i, r.exerciseId, exercises[r.exerciseId].name, Number(r.completed), Number(r.goodForm),
        r.effort, r.reflection, r.setsDone, Number(r.practised), r.version),
    );

    const progress = this.progressFor(kidId, now);
    const insBadge = this.db.prepare("INSERT OR IGNORE INTO kid_badges (kid_id, badge_id, earned_at) VALUES (?, ?, ?)");
    const newBadgeIds = new Set<string>();
    if (score.practised) {
      for (const id of earnedBadgeIds(progress.stats, score.finished)) {
        if (insBadge.run(kidId, id, timestamp).changes) newBadgeIds.add(id);
      }
    }

    const patchIds = [...new Set(score.completed.map((r) => patchFor(r.exerciseId)))];
    const insPatch = this.db.prepare("INSERT OR IGNORE INTO kid_patches (kid_id, patch_id, earned_at) VALUES (?, ?, ?)");
    for (const id of patchIds) insPatch.run(kidId, id, timestamp);
    const collection = new Map(this.patchesFor(kidId).map((patch) => [patch.id, patch]));
    const level = levelFor(xpBefore + score.total);
    return {
      sessionId,
      finished: score.finished,
      xpEarned: score.total,
      breakdown: score.breakdown,
      totalXp: level.xp,
      level,
      levelUp: level.level > levelFor(xpBefore).level,
      streak: progress.streak,
      newBadges: BADGES.filter((b) => newBadgeIds.has(b.id)).map(publicBadge),
      patches: patchIds.map((id) => collection.get(id)!),
    };
  }

  private totalXp(kidId: number): number {
    return (this.db.prepare("SELECT COALESCE(SUM(xp), 0) AS xp FROM sessions WHERE kid_id = ?").get(kidId) as { xp: number }).xp;
  }

  private patchesFor(kidId: number) {
    const rows = this.db
      .prepare("SELECT patch_id AS id, earned_at AS earnedAt FROM kid_patches WHERE kid_id = ? ORDER BY earned_at DESC, rowid")
      .all(kidId) as { id: PatchId; earnedAt: string }[];
    return rows.map(({ id, earnedAt }) => ({ id, ...PATCHES[id], earnedAt }));
  }

  private sessionSummaries(kidId: number): SessionSummary[] {
    const rows = this.db
      .prepare(
        `SELECT plan_id, local_date, finished, exercises_total, exercises_completed, good_form_count, rated_count, warmup_done, cooldown_done
         FROM sessions WHERE kid_id = ? AND practised = 1 ORDER BY completed_at`,
      )
      .all(kidId) as Record<string, number | string>[];
    return rows.map((r) => ({
      planId: String(r.plan_id),
      localDate: String(r.local_date),
      finished: Boolean(r.finished),
      exercisesTotal: Number(r.exercises_total),
      exercisesCompleted: Number(r.exercises_completed),
      goodFormCount: Number(r.good_form_count),
      ratedCount: Number(r.rated_count),
      warmupDone: Boolean(r.warmup_done),
      cooldownDone: Boolean(r.cooldown_done),
    }));
  }

  private progressFor(kidId: number, now: Date) {
    const summaries = this.sessionSummaries(kidId);
    const streak = calculateStreak(summaries.map((s) => s.localDate), toLocalDate(now), this.weeklyGoal);
    const stats = buildBadgeStats(summaries, streak.best);
    return { summaries, streak, stats };
  }

  getProgress(kidId: number, now: Date = new Date()) {
    const kid = this.getKid(kidId);
    const { streak, stats } = this.progressFor(kid.id, now);
    const earned = new Map(
      (this.db.prepare("SELECT badge_id, earned_at FROM kid_badges WHERE kid_id = ?").all(kid.id) as { badge_id: string; earned_at: string }[]).map(
        (r) => [r.badge_id, r.earned_at],
      ),
    );
    return {
      kid,
      level: levelFor(this.totalXp(kid.id)),
      streak,
      stats,
      badges: BADGES.map((b) => ({ ...publicBadge(b), earnedAt: earned.get(b.id) ?? null })),
      patches: this.patchesFor(kid.id),
      recent: this.history(kid.id, 10),
    };
  }

  history(kidId: number, limit = 50) {
    const sessions = this.db
      .prepare(
        `SELECT id, plan_id AS planId, plan_name AS planName, completed_at AS completedAt, local_date AS localDate, xp,
           exercises_total AS exercisesTotal, exercises_completed AS exercisesCompleted, good_form_count AS goodFormCount,
           rated_count AS ratedCount, warmup_done AS warmupDone, cooldown_done AS cooldownDone, finished
         FROM sessions WHERE kid_id = ? ORDER BY completed_at DESC, id DESC LIMIT ?`,
      )
      .all(kidId, limit) as SessionRow[];
    const exStmt = this.db.prepare(
      `SELECT exercise_id AS exerciseId, exercise_name AS name, completed, good_form AS goodForm, effort, reflection,
         sets_done AS setsDone, practised, version FROM session_exercises WHERE session_id = ? ORDER BY position`,
    );
    return sessions.map((s) => ({
      ...s,
      finished: Boolean(s.finished),
      warmupDone: Boolean(s.warmupDone),
      cooldownDone: Boolean(s.cooldownDone),
      exercises: (exStmt.all(s.id) as ExerciseRow[]).map((e) => ({
        ...e,
        completed: Boolean(e.completed),
        practised: Boolean(e.practised),
        goodForm: Boolean(e.goodForm),
      })),
    }));
  }

  deleteSession(id: number) {
    const res = this.db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
    if (res.changes === 0) throw new NotFoundError("Session not found");
  }
}

function choice<T extends string>(value: unknown, choices: readonly T[], field: string): T {
  if (typeof value !== "string" || !choices.includes(value as T)) throw new ValidationError(`Invalid ${field}`);
  return value as T;
}

function flag(value: unknown, field: string): boolean {
  if (value === undefined) return false;
  if (typeof value !== "boolean") throw new ValidationError(`${field} must be true or false`);
  return value;
}

export function parseWorkoutInput(raw: unknown): WorkoutInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ValidationError("Workout data is required");
  const o = raw as Record<string, unknown>;
  if (typeof o.planId !== "string" || !o.planId) throw new ValidationError("planId is required");
  if (o.attemptId !== undefined && (typeof o.attemptId !== "string" || !/^[a-f0-9]{32}$/i.test(o.attemptId))) {
    throw new ValidationError("attemptId must be 32 hexadecimal characters");
  }
  const attemptId = o.attemptId?.toLowerCase();
  if (!Array.isArray(o.results)) throw new ValidationError("results must be a list");
  const results = o.results.map((r, i): ExerciseResult => {
    if (!r || typeof r !== "object" || Array.isArray(r)) throw new ValidationError(`results[${i}] is invalid`);
    const x = r as Record<string, unknown>;
    if (typeof x.exerciseId !== "string") throw new ValidationError(`results[${i}].exerciseId is required`);
    if (typeof x.completed !== "boolean") throw new ValidationError(`results[${i}].completed must be true or false`);
    const setsDone = x.setsDone;
    // A resumed v0.1 workout can carry a new attempt ID but older results.
    const legacy = x.version === undefined && x.practised === undefined && x.reflection === undefined
      && (!attemptId || typeof x.goodForm === "boolean");
    if (setsDone === undefined && !legacy) throw new ValidationError(`results[${i}].setsDone is required`);
    if (setsDone !== undefined && (typeof setsDone !== "number" || !Number.isInteger(setsDone) || setsDone < 0)) {
      throw new ValidationError(`results[${i}].setsDone must be a non-negative whole number`);
    }
    const practised = flag(x.practised, "practised") || x.completed || (setsDone ?? 0) > 0;
    const goodForm = flag(x.goodForm, "goodForm");
    const effort = x.effort == null ? null : choice(x.effort, ["easy", "just-right", "hard"], "effort");
    const reflection = x.reflection == null
      ? (goodForm ? "got-it" : null)
      : choice(x.reflection, ["got-it", "practising", "again"], "reflection");
    return {
      exerciseId: x.exerciseId,
      completed: x.completed,
      setsDone,
      practised,
      version: x.version === undefined ? "normal" : choice(x.version, ["normal", "easier", "harder"] as const, "version"),
      goodForm: practised && goodForm,
      effort: practised ? effort : null,
      reflection: practised ? reflection : null,
    };
  });
  return {
    planId: o.planId,
    attemptId,
    stoppedEarly: flag(o.stoppedEarly, "stoppedEarly"),
    warmupDone: flag(o.warmupDone, "warmupDone"),
    cooldownDone: flag(o.cooldownDone, "cooldownDone"),
    results,
  };
}

function resultsForPlan(plan: Plan, submitted: ExerciseResult[]) {
  if (submitted.length > plan.items.length) throw new ValidationError("More results than plan items");
  return plan.items.map((item, i) => {
    const result = submitted[i];
    if (result && result.exerciseId !== item.exerciseId) throw new ValidationError(`results[${i}] does not match the plan`);
    // A v0.1 client reported completion as a single flag, without a set count.
    const setsDone = result?.setsDone ?? (result?.completed ? item.sets : 0);
    if (setsDone > item.sets) throw new ValidationError(`results[${i}].setsDone exceeds the plan`);
    return {
      exerciseId: item.exerciseId,
      completed: result?.completed === true && setsDone === item.sets,
      setsDone,
      practised: result?.practised ?? false,
      version: result?.version ?? "normal",
      goodForm: result?.goodForm ?? false,
      effort: result?.effort ?? null,
      reflection: result?.reflection ?? null,
    };
  });
}
