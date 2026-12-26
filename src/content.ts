export type ExerciseMode = "reps" | "time";

export interface Variation {
  name: string;
  how: string;
  seconds?: number;
  reps?: number;
  perSide?: boolean;
}

export interface Exercise {
  id: string;
  name: string;
  equipment: string[];
  illustration: string;
  summary: string;
  steps: string[];
  cues: string[];
  mistakes: string[];
  easier: Variation;
  harder: Variation;
  perSide?: boolean;
  adultWatch?: boolean;
  safety?: string;
}

export interface PlanItem {
  exerciseId: string;
  mode: ExerciseMode;
  sets: number;
  reps?: number;
  seconds?: number;
  restSeconds: number;
  note?: string;
  optional?: boolean;
}

export interface WarmMove {
  name: string;
  seconds: number;
  how?: string;
}

export interface Plan {
  id: string;
  name: string;
  emoji: string;
  color: string;
  focus: string;
  description: string;
  minutes: number;
  equipment: string[];
  warmup: WarmMove[];
  items: PlanItem[];
  cooldown: WarmMove[];
  adultNote?: string;
}

const ID_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

export class ValidationError extends Error {}

function str(value: unknown, field: string, { max = 500, required = true } = {}): string {
  if (value === undefined || value === null || value === "") {
    if (required) throw new ValidationError(`${field} is required`);
    return "";
  }
  if (typeof value !== "string") throw new ValidationError(`${field} must be text`);
  const trimmed = value.trim();
  if (required && !trimmed) throw new ValidationError(`${field} is required`);
  if (trimmed.length > max) throw new ValidationError(`${field} is too long`);
  return trimmed;
}

function strList(value: unknown, field: string, { min = 0, max = 12 } = {}): string[] {
  if (!Array.isArray(value)) throw new ValidationError(`${field} must be a list`);
  const list = value.map((v, i) => str(v, `${field}[${i}]`, { max: 300 })).filter(Boolean);
  if (list.length < min) throw new ValidationError(`${field} needs at least ${min} item(s)`);
  if (list.length > max) throw new ValidationError(`${field} has too many items`);
  return list;
}

function int(value: unknown, field: string, min: number, max: number): number {
  const n = typeof value === "string" ? Number.parseInt(value, 10) : value;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) {
    throw new ValidationError(`${field} must be a whole number from ${min} to ${max}`);
  }
  return n;
}

function obj(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ValidationError(`${field} is required`);
  return value as Record<string, unknown>;
}

export function validateId(value: unknown, field = "id"): string {
  const id = str(value, field, { max: 63 });
  if (!ID_RE.test(id)) throw new ValidationError(`${field} must be lowercase letters, numbers and dashes`);
  return id;
}

function variation(value: unknown, field: string): Variation {
  const v = obj(value, field);
  const result: Variation = { name: str(v.name, `${field}.name`, { max: 80 }), how: str(v.how, `${field}.how`) };
  if (v.seconds !== undefined) result.seconds = int(v.seconds, `${field}.seconds`, 5, 600);
  if (v.reps !== undefined) result.reps = int(v.reps, `${field}.reps`, 1, 30);
  if (v.perSide !== undefined) {
    if (typeof v.perSide !== "boolean") throw new ValidationError(`${field}.perSide must be true or false`);
    result.perSide = v.perSide;
  }
  return result;
}

export function validateExercise(input: unknown): Exercise {
  const e = obj(input, "exercise");
  const exercise: Exercise = {
    id: validateId(e.id),
    name: str(e.name, "name", { max: 80 }),
    equipment: strList(e.equipment ?? [], "equipment"),
    illustration: str(e.illustration, "illustration", { max: 63 }),
    summary: str(e.summary, "summary"),
    steps: strList(e.steps, "steps", { min: 1, max: 8 }),
    cues: strList(e.cues, "cues", { min: 1, max: 4 }),
    mistakes: strList(e.mistakes ?? [], "mistakes", { max: 6 }),
    easier: variation(e.easier, "easier"),
    harder: variation(e.harder, "harder"),
  };
  if (e.perSide) exercise.perSide = true;
  if (e.adultWatch) exercise.adultWatch = true;
  const safety = str(e.safety, "safety", { required: false });
  if (safety) exercise.safety = safety;
  return exercise;
}

function warmMoves(value: unknown, field: string): WarmMove[] {
  if (!Array.isArray(value)) throw new ValidationError(`${field} must be a list`);
  return value.map((m, i) => {
    const o = obj(m, `${field}[${i}]`);
    const move: WarmMove = { name: str(o.name, `${field}[${i}].name`, { max: 80 }), seconds: int(o.seconds, `${field}[${i}].seconds`, 5, 600) };
    const how = str(o.how, `${field}[${i}].how`, { required: false });
    if (how) move.how = how;
    return move;
  });
}

export function validatePlan(input: unknown, exerciseIds: Set<string>): Plan {
  const p = obj(input, "plan");
  if (!Array.isArray(p.items) || p.items.length === 0) throw new ValidationError("A plan needs at least one exercise");
  const items: PlanItem[] = p.items.map((raw, i) => {
    const o = obj(raw, `items[${i}]`);
    const exerciseId = validateId(o.exerciseId, `items[${i}].exerciseId`);
    if (!exerciseIds.has(exerciseId)) throw new ValidationError(`Unknown exercise "${exerciseId}"`);
    const mode = o.mode === "time" ? "time" : o.mode === "reps" ? "reps" : null;
    if (!mode) throw new ValidationError(`items[${i}].mode must be reps or time`);
    const item: PlanItem = {
      exerciseId,
      mode,
      sets: int(o.sets, `items[${i}].sets`, 1, 6),
      restSeconds: int(o.restSeconds ?? 30, `items[${i}].restSeconds`, 0, 300),
    };
    if (mode === "reps") item.reps = int(o.reps, `items[${i}].reps`, 1, 30);
    else item.seconds = int(o.seconds, `items[${i}].seconds`, 5, 600);
    const note = str(o.note, `items[${i}].note`, { required: false, max: 200 });
    if (note) item.note = note;
    if (o.optional) item.optional = true;
    return item;
  });
  const color = str(p.color ?? "#3b82f6", "color", { max: 20 });
  const plan: Plan = {
    id: validateId(p.id),
    name: str(p.name, "name", { max: 60 }),
    emoji: str(p.emoji ?? "💪", "emoji", { max: 8 }),
    color: /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#3b82f6",
    focus: str(p.focus, "focus", { max: 120 }),
    description: str(p.description, "description"),
    minutes: int(p.minutes, "minutes", 5, 90),
    equipment: strList(p.equipment ?? [], "equipment", { max: 12 }),
    warmup: warmMoves(p.warmup ?? [], "warmup"),
    items,
    cooldown: warmMoves(p.cooldown ?? [], "cooldown"),
  };
  const adultNote = str(p.adultNote, "adultNote", { required: false });
  if (adultNote) plan.adultNote = adultNote;
  return plan;
}
