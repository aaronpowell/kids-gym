// Reward practice and honest check-ins, never speed, load or difficulty.

export type Effort = "easy" | "just-right" | "hard";
export type Reflection = "got-it" | "practising" | "again";
export type ExerciseVersion = "normal" | "easier" | "harder";

export interface ExerciseResult {
  exerciseId: string;
  completed: boolean;
  setsDone?: number;
  practised?: boolean;
  version?: ExerciseVersion;
  goodForm?: boolean;
  reflection?: Reflection | null;
  effort: Effort | null;
}

export interface WorkoutInput {
  planId: string;
  attemptId?: string;
  stoppedEarly?: boolean;
  warmupDone: boolean;
  cooldownDone: boolean;
  results: ExerciseResult[];
}

export interface XpBreakdown {
  label: string;
  xp: number;
}

export const XP_RULES = {
  finishWorkout: 30,
  perExercise: 10,
  perGoodForm: 5,
  perEffortRating: 2,
  warmup: 5,
  cooldown: 5,
  allExercisesBonus: 10,
} as const;

/** Score the required plan positions, including skipped and unvisited ones. */
export function calculateXp(input: WorkoutInput) {
  const completed = input.results.filter((r) => r.completed);
  const practised = input.results.some((r) => r.practised || r.completed || (r.setsDone ?? 0) > 0);
  const finished = !input.stoppedEarly && completed.length > 0 && completed.length === input.results.length;
  const reflections = completed.filter((r) => r.reflection || r.goodForm).length;
  const rated = completed.filter((r) => r.effort != null).length;
  const breakdown: XpBreakdown[] = [];
  if (finished) breakdown.push({ label: "Workout finished", xp: XP_RULES.finishWorkout });
  if (practised && input.warmupDone) breakdown.push({ label: "Warm-up", xp: XP_RULES.warmup });
  if (completed.length > 0) {
    breakdown.push({ label: `${completed.length} ${completed.length === 1 ? "exercise" : "exercises"} done`, xp: completed.length * XP_RULES.perExercise });
  }
  if (reflections > 0) breakdown.push({ label: `${reflections} × form check-in`, xp: reflections * XP_RULES.perGoodForm });
  if (rated > 0) breakdown.push({ label: `${rated} × effort check`, xp: rated * XP_RULES.perEffortRating });
  if (finished) breakdown.push({ label: "Every main exercise bonus", xp: XP_RULES.allExercisesBonus });
  if (practised && input.cooldownDone) breakdown.push({ label: "Cool-down", xp: XP_RULES.cooldown });
  return {
    total: breakdown.reduce((sum, b) => sum + b.xp, 0),
    breakdown,
    practised,
    finished,
    completed,
    reflections,
    rated,
  };
}

export const PATCHES = {
  "quiet-feet": { name: "Quiet Feet", description: "Practised placing your feet with care." },
  "strong-line": { name: "Strong Line", description: "Practised keeping your middle steady." },
  "smooth-strokes": { name: "Smooth Strokes", description: "Practised the rhythm of a rowing stroke." },
  "pedal-circles": { name: "Pedal Circles", description: "Practised turning the pedals smoothly." },
  "steady-balance": { name: "Steady Balance", description: "Practised staying balanced as you move." },
  "smooth-control": { name: "Smooth Control", description: "Practised moving with control." },
};
export type PatchId = keyof typeof PATCHES;

export function patchFor(exerciseId: string): PatchId {
  if (["bodyweight-squat", "db-goblet-squat", "kb-goblet-squat", "step-up"].includes(exerciseId)) return "quiet-feet";
  if (["handle-push-up", "push-up-hold", "glute-bridge", "plank", "side-plank", "dead-bug", "bird-dog"].includes(exerciseId)) return "strong-line";
  if (["row-technique", "row-intervals", "row-sprint"].includes(exerciseId)) return "smooth-strokes";
  if (["bike-easy", "bike-intervals"].includes(exerciseId)) return "pedal-circles";
  if (["single-leg-balance", "farmers-walk", "suitcase-carry", "kb-deadlift", "kb-halo", "kb-swing"].includes(exerciseId)) return "steady-balance";
  return "smooth-control";
}

export interface Level {
  level: number;
  name: string;
  minXp: number;
}

export const LEVELS: Level[] = [
  { level: 1, name: "Warm-Up Rookie", minXp: 0 },
  { level: 2, name: "Form Finder", minXp: 100 },
  { level: 3, name: "Steady Starter", minXp: 300 },
  { level: 4, name: "Balance Buddy", minXp: 600 },
  { level: 5, name: "Core Commander", minXp: 1000 },
  { level: 6, name: "Technique Tiger", minXp: 1500 },
  { level: 7, name: "Smooth Mover", minXp: 2200 },
  { level: 8, name: "Control Captain", minXp: 3000 },
  { level: 9, name: "Form Master", minXp: 4000 },
  { level: 10, name: "Gym Legend", minXp: 5500 },
];

export interface LevelProgress extends Level {
  xp: number;
  nextLevel: Level | null;
  xpIntoLevel: number;
  xpForNext: number | null;
  progress: number;
}

export function levelFor(xp: number): LevelProgress {
  let current = LEVELS[0];
  for (const level of LEVELS) if (xp >= level.minXp) current = level;
  const next = LEVELS.find((l) => l.level === current.level + 1) ?? null;
  const xpIntoLevel = xp - current.minXp;
  const xpForNext = next ? next.minXp - current.minXp : null;
  return {
    ...current,
    xp,
    nextLevel: next,
    xpIntoLevel,
    xpForNext,
    progress: xpForNext ? Math.min(1, xpIntoLevel / xpForNext) : 1,
  };
}

/** Formats a Date as YYYY-MM-DD in the process's local time zone (set TZ in the container). */
export function toLocalDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Monday (YYYY-MM-DD) of the week containing the given local date. */
export function weekStart(date: string): string {
  const d = parseDate(date);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

function addWeeks(week: string, n: number): string {
  const d = parseDate(week);
  d.setUTCDate(d.getUTCDate() + n * 7);
  return d.toISOString().slice(0, 10);
}

export interface StreakInfo {
  current: number;
  best: number;
  thisWeek: number;
  goal: number;
}

/**
 * Weekly streaks: a week counts once it has `goal` distinct practice days. The current week
 * never breaks a streak while it is still in progress.
 */
export function calculateStreak(sessionDates: string[], today: string, goal: number): StreakInfo {
  const counts = new Map<string, number>();
  for (const date of new Set(sessionDates)) {
    const week = weekStart(date);
    counts.set(week, (counts.get(week) ?? 0) + 1);
  }
  const met = (week: string) => (counts.get(week) ?? 0) >= goal;
  const thisWeekStart = weekStart(today);

  let current = 0;
  let week = thisWeekStart;
  if (met(week)) current++;
  week = addWeeks(week, -1);
  while (met(week)) {
    current++;
    week = addWeeks(week, -1);
  }

  const metWeeks = [...counts.keys()].filter(met).sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const w of metWeeks) {
    run = prev && addWeeks(prev, 1) === w ? run + 1 : 1;
    best = Math.max(best, run);
    prev = w;
  }

  return { current, best: Math.max(best, current), thisWeek: counts.get(thisWeekStart) ?? 0, goal };
}

export interface SessionSummary {
  planId: string;
  localDate: string;
  finished: boolean;
  exercisesTotal: number;
  exercisesCompleted: number;
  goodFormCount: number;
  ratedCount: number;
  warmupDone: boolean;
  cooldownDone: boolean;
}

export interface BadgeStats {
  totalWorkouts: number;
  distinctPlans: number;
  planCounts: Record<string, number>;
  totalGoodForm: number;
  perfectFormWorkouts: number;
  fullWorkouts: number;
  ratedWorkouts: number;
  bestStreak: number;
}

export function buildBadgeStats(sessions: SessionSummary[], bestStreak: number): BadgeStats {
  const planCounts: Record<string, number> = {};
  let totalWorkouts = 0;
  let totalGoodForm = 0;
  let perfectFormWorkouts = 0;
  let fullWorkouts = 0;
  let ratedWorkouts = 0;
  for (const s of sessions) {
    // Keep the v0.1 aggregate keys, now counting every honest reflection.
    totalGoodForm += s.goodFormCount;
    if (!s.finished || !s.exercisesCompleted) continue;
    totalWorkouts++;
    planCounts[s.planId] = Object.hasOwn(planCounts, s.planId) ? planCounts[s.planId] + 1 : 1;
    if (s.goodFormCount === s.exercisesCompleted) perfectFormWorkouts++;
    if (s.warmupDone && s.cooldownDone && s.exercisesCompleted === s.exercisesTotal) fullWorkouts++;
    if (s.ratedCount === s.exercisesCompleted) ratedWorkouts++;
  }
  return {
    totalWorkouts,
    distinctPlans: Object.keys(planCounts).length,
    planCounts,
    totalGoodForm,
    perfectFormWorkouts,
    fullWorkouts,
    ratedWorkouts,
    bestStreak,
  };
}

export interface Badge {
  id: string;
  name: string;
  emoji: string;
  description: string;
  onPractice?: boolean;
  earned: (stats: BadgeStats) => boolean;
}

export const BADGES: Badge[] = [
  { id: "first-steps", name: "First Steps", emoji: "👟", description: "Finish your first workout", earned: (s) => s.totalWorkouts >= 1 },
  { id: "form-focus", name: "Form Focus", emoji: "⭐", description: "Share an honest form check-in for every main exercise in a finished workout", earned: (s) => s.perfectFormWorkouts >= 1 },
  { id: "full-house", name: "Full House", emoji: "🏠", description: "Warm-up, every main exercise and cool-down in one go", earned: (s) => s.fullWorkouts >= 1 },
  { id: "honest-coach", name: "Honest Coach", emoji: "🗣️", description: "Rate your effort on every main exercise in 5 workouts", earned: (s) => s.ratedWorkouts >= 5 },
  { id: "high-five", name: "High Five", emoji: "🖐️", description: "Finish 5 workouts", earned: (s) => s.totalWorkouts >= 5 },
  { id: "perfect-ten", name: "Perfect Ten", emoji: "🔟", description: "Finish 10 workouts", earned: (s) => s.totalWorkouts >= 10 },
  { id: "silver-sneakers", name: "Super Sneakers", emoji: "🏅", description: "Finish 25 workouts", earned: (s) => s.totalWorkouts >= 25 },
  { id: "explorer", name: "Explorer", emoji: "🧭", description: "Try 6 different plans", earned: (s) => s.distinctPlans >= 6 },
  { id: "row-pro", name: "Row Pro", emoji: "🚣", description: "Do Row & Core 3 times", earned: (s) => (s.planCounts["row-and-core"] ?? 0) >= 3 },
  { id: "pedal-power", name: "Pedal Power", emoji: "🚲", description: "Do Bike & Balance 3 times", earned: (s) => (s.planCounts["bike-and-balance"] ?? 0) >= 3 },
  { id: "bell-ringer", name: "Bell Ringer", emoji: "🔔", description: "Do Kettlebell Skills 3 times", earned: (s) => (s.planCounts["kettlebell-skills"] ?? 0) >= 3 },
  { id: "form-hero", name: "Form Hero", emoji: "🦸", description: "Share 50 honest form check-ins", onPractice: true, earned: (s) => s.totalGoodForm >= 50 },
  { id: "on-a-roll", name: "On a Roll", emoji: "🔥", description: "Hit your weekly goal 2 weeks in a row", onPractice: true, earned: (s) => s.bestStreak >= 2 },
  { id: "month-of-moves", name: "Month of Moves", emoji: "📅", description: "Hit your weekly goal 4 weeks in a row", onPractice: true, earned: (s) => s.bestStreak >= 4 },
];

export function earnedBadgeIds(stats: BadgeStats, finished = true): string[] {
  return BADGES.filter((b) => (finished || b.onPractice) && b.earned(stats)).map((b) => b.id);
}

export function publicBadge(b: Badge) {
  return { id: b.id, name: b.name, emoji: b.emoji, description: b.description };
}
