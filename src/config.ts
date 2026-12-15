import path from "node:path";

export interface KidSeed {
  name: string;
  age: number | null;
}

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  parentPin: string;
  parentPinIsDefault: boolean;
  kids: KidSeed[];
  weeklyGoal: number;
}

export const DEFAULT_PARENT_PIN = "1234";

/** Parses `KIDS=Name:age,Name:age` (age optional). */
export function parseKids(value: string | undefined): KidSeed[] {
  if (!value) return [];
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [rawName, rawAge] = part.split(":").map((s) => s.trim());
      const age = rawAge ? Number.parseInt(rawAge, 10) : NaN;
      return { name: rawName, age: Number.isFinite(age) ? age : null };
    })
    .filter((kid) => kid.name.length > 0);
}

function intFromEnv(value: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = value ? Number.parseInt(value, 10) : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const pin = env.PARENT_PIN?.trim();
  return {
    port: intFromEnv(env.PORT, 8080, 1, 65535),
    host: env.HOST?.trim() || "0.0.0.0",
    dataDir: path.resolve(env.DATA_DIR?.trim() || "./data"),
    parentPin: pin || DEFAULT_PARENT_PIN,
    parentPinIsDefault: !pin,
    kids: parseKids(env.KIDS),
    weeklyGoal: intFromEnv(env.WEEKLY_GOAL, 2, 1, 7),
  };
}
