import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { timingSafeEqual } from "node:crypto";
import { loadConfig, type Config } from "./config.ts";
import { ValidationError } from "./content.ts";
import { BADGES, LEVELS, XP_RULES, publicBadge } from "./game.ts";
import { AttemptConflictError, NotFoundError, Store, loadSeedContent } from "./store.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PUBLIC_DIR = path.join(ROOT, "public");
export const CONTENT_DIR = path.join(ROOT, "content");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Handler = (ctx: { req: http.IncomingMessage; params: string[]; body: unknown; url: URL }) => unknown | Promise<unknown>;

interface Route {
  method: string;
  pattern: RegExp;
  parent: boolean;
  handler: Handler;
}

function send(res: http.ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(payload);
}

async function readBody(req: http.IncomingMessage): Promise<unknown> {
  if (req.method === "GET" || req.method === "DELETE") return undefined;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 512 * 1024) throw new HttpError(413, "Request too large");
    chunks.push(chunk as Buffer);
  }
  if (!size) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
}

function pinMatches(given: string | undefined, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function idParam(value: string): number {
  const n = Number.parseInt(value, 10);
  if (!Number.isInteger(n) || n < 1) throw new HttpError(400, "Invalid id");
  return n;
}

function optionalAge(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  if (!Number.isInteger(n)) throw new ValidationError("Age must be a number");
  return n;
}

export function createApp(store: Store, config: Pick<Config, "parentPin" | "parentPinIsDefault" | "weeklyGoal">) {
  const routes: Route[] = [];
  const route = (method: string, pattern: string, handler: Handler, parent = false) =>
    routes.push({ method, pattern: new RegExp(`^${pattern}$`), handler, parent });

  // Failed PIN attempts are throttled per client to keep curious kids guessing slowly.
  const failures = new Map<string, { count: number; until: number }>();

  route("GET", "/healthz", () => ({ ok: true }));
  route("GET", "/api/meta", () => ({
    levels: LEVELS,
    badges: BADGES.map(publicBadge),
    xpRules: XP_RULES,
    weeklyGoal: config.weeklyGoal,
    parentPinIsDefault: config.parentPinIsDefault,
  }));

  route("GET", "/api/kids", () => store.listKids().map((kid) => ({ ...kid, progress: summary(kid.id) })));
  route("PUT", "/api/kids/(\\d+)/appearance", ({ params, body }) => store.setAppearance(idParam(params[0]), body));
  route("PUT", "/api/kids/(\\d+)/kit", ({ params, body }) => {
    if (!body || typeof body !== "object" || !("kit" in body) || Object.keys(body).length !== 1) {
      throw new ValidationError("Only kit can be changed here");
    }
    return store.setKit(idParam(params[0]), body.kit);
  });
  route("GET", "/api/kids/(\\d+)/progress", ({ params }) => store.getProgress(idParam(params[0])));
  route("POST", "/api/kids/(\\d+)/sessions", ({ params, body }) => store.recordSession(idParam(params[0]), body));

  route("GET", "/api/plans", () => {
    const supervised = new Set(store.listExercises().filter((e) => e.adultWatch).map((e) => e.id));
    return store.listPlans().map((p) => ({
      ...p,
      isStarter: store.isSeed("plan", p.id),
      adultWatch: p.items.some((item) => item.optional || supervised.has(item.exerciseId)),
    }));
  });
  route("GET", "/api/plans/([a-z0-9-]+)", ({ params }) => store.getPlanWithExercises(params[0]));
  route("GET", "/api/exercises", () => store.listExercises().map((e) => ({ ...e, isStarter: store.isSeed("exercise", e.id) })));

  route("POST", "/api/parent/login", () => ({ ok: true }), true);
  route("POST", "/api/parent/kids", ({ body }) => {
    const b = (body ?? {}) as Record<string, unknown>;
    return store.addKid(String(b.name ?? ""), optionalAge(b.age), typeof b.avatar === "string" ? b.avatar : undefined);
  }, true);
  route("PUT", "/api/parent/kids/(\\d+)", ({ params, body }) => {
    const b = (body ?? {}) as Record<string, unknown>;
    return store.updateKid(idParam(params[0]), {
      name: typeof b.name === "string" ? b.name : undefined,
      age: "age" in b ? optionalAge(b.age) : undefined,
      avatar: typeof b.avatar === "string" ? b.avatar : undefined,
    });
  }, true);
  route("DELETE", "/api/parent/kids/(\\d+)", ({ params }) => (store.deleteKid(idParam(params[0])), { ok: true }), true);
  route("GET", "/api/parent/kids/(\\d+)/history", ({ params }) => store.history(idParam(params[0]), 200), true);
  route("DELETE", "/api/parent/sessions/(\\d+)", ({ params }) => (store.deleteSession(idParam(params[0])), { ok: true }), true);
  route("PUT", "/api/parent/plans/([a-z0-9-]+)", ({ params, body }) => {
    if ((body as { id?: unknown })?.id !== params[0]) throw new ValidationError("Plan id cannot change");
    return store.savePlan(body);
  }, true);
  route("POST", "/api/parent/plans", ({ body }) => {
    const id = (body as { id?: unknown })?.id;
    if (typeof id === "string" && store.listPlans().some((p) => p.id === id)) throw new ValidationError("A plan with that id exists");
    return store.savePlan(body);
  }, true);
  route("DELETE", "/api/parent/plans/([a-z0-9-]+)", ({ params }) => (store.deletePlan(params[0]), { ok: true }), true);
  route("POST", "/api/parent/plans/([a-z0-9-]+)/reset", ({ params }) => store.resetToSeed("plan", params[0]), true);
  route("PUT", "/api/parent/exercises/([a-z0-9-]+)", ({ params, body }) => {
    if ((body as { id?: unknown })?.id !== params[0]) throw new ValidationError("Exercise id cannot change");
    return store.saveExercise(body);
  }, true);
  route("POST", "/api/parent/exercises", ({ body }) => {
    const id = (body as { id?: unknown })?.id;
    if (typeof id === "string" && store.listExercises().some((e) => e.id === id)) throw new ValidationError("An exercise with that id exists");
    return store.saveExercise(body);
  }, true);
  route("DELETE", "/api/parent/exercises/([a-z0-9-]+)", ({ params }) => (store.deleteExercise(params[0]), { ok: true }), true);
  route("POST", "/api/parent/exercises/([a-z0-9-]+)/reset", ({ params }) => store.resetToSeed("exercise", params[0]), true);

  function summary(kidId: number) {
    const p = store.getProgress(kidId);
    return { level: p.level, streak: p.streak, badgeCount: p.badges.filter((b) => b.earnedAt).length, workouts: p.stats.totalWorkouts };
  }

  function checkParent(req: http.IncomingMessage) {
    const key = req.socket.remoteAddress ?? "unknown";
    const now = Date.now();
    const state = failures.get(key);
    if (state && state.until > now) throw new HttpError(429, "Too many tries. Wait a minute.");
    const pin = req.headers["x-parent-pin"];
    if (!pinMatches(Array.isArray(pin) ? pin[0] : pin, config.parentPin)) {
      const count = (state?.count ?? 0) + 1;
      failures.set(key, count >= 5 ? { count: 0, until: now + 60_000 } : { count, until: 0 });
      throw new HttpError(401, "Parent PIN needed");
    }
    failures.delete(key);
  }

  async function handleApi(req: http.IncomingMessage, res: http.ServerResponse, url: URL) {
    const matching = routes.filter((r) => r.pattern.test(url.pathname));
    const match = matching.find((r) => r.method === req.method);
    if (!match) return send(res, matching.length ? 405 : 404, { error: matching.length ? "Method not allowed" : "Not found" });
    try {
      if (match.parent) checkParent(req);
      const params = url.pathname.match(match.pattern)!.slice(1);
      const body = await readBody(req);
      const result = await match.handler({ req, params, body, url });
      send(res, req.method === "POST" && !url.pathname.endsWith("/login") && !url.pathname.endsWith("/reset") ? 201 : 200, result);
    } catch (err) {
      if (err instanceof HttpError) return send(res, err.status, { error: err.message });
      if (err instanceof ValidationError) return send(res, 400, { error: err.message });
      if (err instanceof NotFoundError) return send(res, 404, { error: err.message });
      if (err instanceof AttemptConflictError) return send(res, 409, { error: err.message });
      console.error(err);
      send(res, 500, { error: "Something went wrong" });
    }
  }

  function serveStatic(req: http.IncomingMessage, res: http.ServerResponse, url: URL) {
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/" || !path.extname(rel)) rel = "/index.html";
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, { error: "Forbidden" });
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, { error: "Not found" });
      res.writeHead(200, {
        "content-type": MIME[path.extname(file)] ?? "application/octet-stream",
        "cache-control": "no-cache",
        "x-content-type-options": "nosniff",
      });
      res.end(req.method === "HEAD" ? undefined : data);
    });
  }

  return http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname.startsWith("/api/") || url.pathname === "/healthz") {
      void handleApi(req, res, url);
    } else if (req.method === "GET" || req.method === "HEAD") {
      serveStatic(req, res, url);
    } else {
      send(res, 405, { error: "Method not allowed" });
    }
  });
}

function main() {
  const config = loadConfig();
  const store = new Store({
    file: path.join(config.dataDir, "kids-gym.sqlite"),
    seed: loadSeedContent(CONTENT_DIR),
    weeklyGoal: config.weeklyGoal,
  });
  store.ensureKids(config.kids);
  if (config.parentPinIsDefault) {
    console.warn("PARENT_PIN is not set; using the default PIN 1234. Set PARENT_PIN to keep kids out of edit mode.");
  }
  const server = createApp(store, config);
  server.listen(config.port, config.host, () => {
    console.log(`kids-gym listening on http://${config.host}:${config.port} (data: ${config.dataDir})`);
  });
  const shutdown = () => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
