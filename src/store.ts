import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { KidSeed } from "./config.ts";
import { ValidationError, validateExercise, validatePlan, type Exercise, type Plan } from "./content.ts";
import {
  BADGES,
  buildBadgeStats,
  calculateStreak,
  calculateXp,
  earnedBadgeIds,
  levelFor,
  publicBadge,
  toLocalDate,
  type Effort,
  type ExerciseResult,
  type SessionSummary,
  type WorkoutInput,
} from "./game.ts";

export interface SeedContent {
  exercises: Exercise[];
  plans: Plan[];
}

export interface Kid {
  id: number;
  name: string;
  age: number | null;
  avatar: string;
}

const AVATARS = ["🦊", "🐯", "🐼", "🦁", "🐨", "🐸", "🦖", "🐙", "🦄", "🐳"];
const EFFORTS: Effort[] = ["easy", "just-right", "hard"];

export class NotFoundError extends Error {}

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
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.migrate();
    this.applySeed();
  }

  close() {
    this.db.close();
  }

  private migrate() {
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
    `);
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
    return this.db.prepare("SELECT id, name, age, avatar FROM kids ORDER BY id").all() as unknown as Kid[];
  }

  getKid(id: number): Kid {
    const kid = this.db.prepare("SELECT id, name, age, avatar FROM kids WHERE id = ?").get(id) as Kid | undefined;
    if (!kid) throw new NotFoundError("Kid not found");
    return kid;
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
    for (const item of plan.items) exercises[item.exerciseId] ??= this.getExercise(item.exerciseId);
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
    const kid = this.getKid(kidId);
    const input = parseWorkoutInput(raw);
    const { plan } = this.getPlanWithExercises(input.planId);
    const exerciseNames = new Map(this.listExercises().map((e) => [e.id, e.name]));
    for (const r of input.results) {
      if (!exerciseNames.has(r.exerciseId)) throw new ValidationError(`Unknown exercise "${r.exerciseId}"`);
    }
    const badgesBefore = new Set(this.badgeIdsFor(kid.id));
    const xpBefore = this.totalXp(kid.id);
    const { total, breakdown } = calculateXp(input);
    const completed = input.results.filter((r) => r.completed);

    this.db.exec("BEGIN");
    try {
      const res = this.db
        .prepare(
          `INSERT INTO sessions (kid_id, plan_id, plan_name, completed_at, local_date, xp, exercises_total, exercises_completed,
             good_form_count, rated_count, warmup_done, cooldown_done) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          kid.id,
          plan.id,
          plan.name,
          now.toISOString(),
          toLocalDate(now),
          total,
          input.results.length,
          completed.length,
          completed.filter((r) => r.goodForm).length,
          completed.filter((r) => r.effort).length,
          input.warmupDone ? 1 : 0,
          input.cooldownDone ? 1 : 0,
        );
      const sessionId = Number(res.lastInsertRowid);
      const ins = this.db.prepare(
        "INSERT INTO session_exercises (session_id, position, exercise_id, exercise_name, completed, good_form, effort) VALUES (?, ?, ?, ?, ?, ?, ?)",
      );
      input.results.forEach((r, i) =>
        ins.run(sessionId, i, r.exerciseId, exerciseNames.get(r.exerciseId)!, r.completed ? 1 : 0, r.completed && r.goodForm ? 1 : 0, r.completed ? r.effort : null),
      );

      const progress = this.progressFor(kid.id, now);
      const newBadgeIds = earnedBadgeIds(progress.stats).filter((id) => !badgesBefore.has(id));
      const insBadge = this.db.prepare("INSERT OR IGNORE INTO kid_badges (kid_id, badge_id, earned_at) VALUES (?, ?, ?)");
      for (const id of newBadgeIds) insBadge.run(kid.id, id, now.toISOString());
      this.db.exec("COMMIT");

      const levelBefore = levelFor(xpBefore);
      const level = levelFor(xpBefore + total);
      return {
        sessionId,
        xpEarned: total,
        breakdown,
        totalXp: level.xp,
        level,
        levelUp: level.level > levelBefore.level,
        streak: progress.streak,
        newBadges: BADGES.filter((b) => newBadgeIds.includes(b.id)).map(publicBadge),
      };
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  private totalXp(kidId: number): number {
    return (this.db.prepare("SELECT COALESCE(SUM(xp), 0) AS xp FROM sessions WHERE kid_id = ?").get(kidId) as { xp: number }).xp;
  }

  private badgeIdsFor(kidId: number): string[] {
    return (this.db.prepare("SELECT badge_id FROM kid_badges WHERE kid_id = ?").all(kidId) as { badge_id: string }[]).map((r) => r.badge_id);
  }

  private sessionSummaries(kidId: number): SessionSummary[] {
    const rows = this.db
      .prepare(
        `SELECT plan_id, local_date, exercises_total, exercises_completed, good_form_count, rated_count, warmup_done, cooldown_done
         FROM sessions WHERE kid_id = ? ORDER BY completed_at`,
      )
      .all(kidId) as Record<string, number | string>[];
    return rows.map((r) => ({
      planId: String(r.plan_id),
      localDate: String(r.local_date),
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
      recent: this.history(kid.id, 10),
    };
  }

  history(kidId: number, limit = 50) {
    const sessions = this.db
      .prepare(
        `SELECT id, plan_id AS planId, plan_name AS planName, completed_at AS completedAt, local_date AS localDate, xp,
           exercises_total AS exercisesTotal, exercises_completed AS exercisesCompleted, good_form_count AS goodFormCount,
           warmup_done AS warmupDone, cooldown_done AS cooldownDone
         FROM sessions WHERE kid_id = ? ORDER BY completed_at DESC, id DESC LIMIT ?`,
      )
      .all(kidId, limit) as Record<string, unknown>[];
    const exStmt = this.db.prepare(
      "SELECT exercise_id AS exerciseId, exercise_name AS name, completed, good_form AS goodForm, effort FROM session_exercises WHERE session_id = ? ORDER BY position",
    );
    return sessions.map((s) => ({
      ...s,
      warmupDone: Boolean(s.warmupDone),
      cooldownDone: Boolean(s.cooldownDone),
      exercises: (exStmt.all(s.id as number) as Record<string, unknown>[]).map((e) => ({
        ...e,
        completed: Boolean(e.completed),
        goodForm: Boolean(e.goodForm),
      })),
    }));
  }

  deleteSession(id: number) {
    const res = this.db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
    if (res.changes === 0) throw new NotFoundError("Session not found");
  }
}

export function parseWorkoutInput(raw: unknown): WorkoutInput {
  if (!raw || typeof raw !== "object") throw new ValidationError("Workout data is required");
  const o = raw as Record<string, unknown>;
  if (typeof o.planId !== "string" || !o.planId) throw new ValidationError("planId is required");
  if (!Array.isArray(o.results)) throw new ValidationError("results must be a list");
  if (o.results.length > 30) throw new ValidationError("Too many results");
  const results: ExerciseResult[] = o.results.map((r, i) => {
    if (!r || typeof r !== "object") throw new ValidationError(`results[${i}] is invalid`);
    const x = r as Record<string, unknown>;
    if (typeof x.exerciseId !== "string") throw new ValidationError(`results[${i}].exerciseId is required`);
    const effort = EFFORTS.includes(x.effort as Effort) ? (x.effort as Effort) : null;
    const completed = x.completed !== false;
    return { exerciseId: x.exerciseId, completed, goodForm: completed && x.goodForm === true, effort: completed ? effort : null };
  });
  return { planId: o.planId, warmupDone: o.warmupDone === true, cooldownDone: o.cooldownDone === true, results };
}
