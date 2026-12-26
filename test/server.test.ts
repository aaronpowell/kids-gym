import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { CONTENT_DIR, createApp } from "../src/server.ts";
import { Store, loadSeedContent } from "../src/store.ts";

describe("HTTP API", () => {
  const store = new Store({ file: ":memory:", seed: loadSeedContent(CONTENT_DIR) });
  const server = createApp(store, { parentPin: "9999", parentPinIsDefault: false, weeklyGoal: 2 });
  let base = "";

  before(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  after(() => {
    server.close();
    store.close();
  });

  const json = async (path: string, init: RequestInit = {}) => {
    const res = await fetch(base + path, { ...init, headers: { "content-type": "application/json", ...(init.headers || {}) } });
    return { status: res.status, body: await res.json() };
  };

  it("serves the UI shell for the root and client-side routes", async () => {
    for (const p of ["/", "/kid/1"]) {
      const res = await fetch(base + p);
      assert.equal(res.status, 200);
      assert.match(await res.text(), /<main id="app"/);
    }
    const js = await fetch(base + "/js/app.js");
    assert.match(js.headers.get("content-type") || "", /javascript/);
    const font = await fetch(base + "/fonts/nunito-latin-wght-normal.woff2", { method: "HEAD" });
    assert.equal(font.headers.get("content-type"), "font/woff2");
  });

  it("blocks path traversal", async () => {
    const res = await fetch(base + "/..%2f..%2fpackage.json");
    assert.notEqual(res.status, 200);
  });

  it("reports health", async () => {
    assert.deepEqual((await json("/healthz")).body, { ok: true });
  });

  it("requires the parent PIN for parent routes", async () => {
    assert.equal((await json("/api/parent/kids", { method: "POST", body: JSON.stringify({ name: "Kid A" }) })).status, 401);
    const ok = await json("/api/parent/kids", { method: "POST", headers: { "x-parent-pin": "9999" }, body: JSON.stringify({ name: "Kid A", age: 8 }) });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.name, "Kid A");
  });

  it("runs a workout end to end", async () => {
    const kids = (await json("/api/kids")).body;
    const kidId = kids[0].id;
    const { plan } = (await json("/api/plans/power-play")).body;
    const results = plan.items.map((i: { exerciseId: string }) => ({ exerciseId: i.exerciseId, completed: true, goodForm: true, effort: "easy" }));
    const res = await json(`/api/kids/${kidId}/sessions`, { method: "POST", body: JSON.stringify({ planId: plan.id, warmupDone: true, cooldownDone: true, results }) });
    assert.equal(res.status, 201);
    assert.ok(res.body.xpEarned > 0);
    const progress = (await json(`/api/kids/${kidId}/progress`)).body;
    assert.equal(progress.stats.totalWorkouts, 1);
    assert.equal(progress.recent[0].planId, "power-play");
  });

  it("updates one kid's kit without exposing parent profile edits", async () => {
    const kid = store.addKid("Kit kid", 9, "🐙");
    const other = store.addKid("Another kid", 10);
    const put = (body: unknown) => json(`/api/kids/${kid.id}/kit`, { method: "PUT", body: JSON.stringify(body) });
    for (const kit of ["blue", "mint", "gold", "berry"]) {
      const result = await put({ kit });
      assert.equal(result.status, 200);
      assert.deepEqual(result.body, { ...kid, kit });
    }
    for (const body of [{ kit: "red" }, { kit: null }, { kit: ["blue"] }, { kit: "gold", avatar: "🐯" }, { name: "Other" }]) {
      assert.equal((await put(body)).status, 400);
    }
    const kids = (await json("/api/kids")).body;
    assert.equal(kids.find((k: { id: number }) => k.id === kid.id).kit, "berry");
    assert.equal(kids.find((k: { id: number }) => k.id === other.id).kit, null);
    assert.deepEqual((await json(`/api/kids/${kid.id}/progress`)).body.kid, { ...kid, kit: "berry" });
    assert.equal((await json("/api/kids/9999/kit", { method: "PUT", body: JSON.stringify({ kit: "mint" }) })).status, 404);
  });

  it("saves only complete preset choices for one athlete independently of their emoji and rewards", async () => {
    const kid = store.addKid("Athlete A", 8, "🐯");
    const other = store.addKid("Athlete B", 10);
    const appearance = {
      skinTone: "light", hairstyle: "curls", hairColour: "purple", eyeColour: "green",
      shortsColour: "navy", glasses: "square", headband: "gold",
    };
    const choices = { ...appearance, kit: "mint" };
    const put = (body: unknown, id = kid.id) => json(`/api/kids/${id}/appearance`, { method: "PUT", body: JSON.stringify(body) });
    const saved = await put(choices);
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body, { ...kid, kit: "mint", appearance });
    for (const field of Object.keys(choices)) {
      assert.equal((await put({ ...choices, [field]: "not-a-preset" })).status, 400);
    }
    for (const body of [null, [], { kit: "gold" }, { ...choices, glasses: ["round"] }, { ...choices, avatar: "🐸" }, { ...choices, name: "New" }]) {
      assert.equal((await put(body)).status, 400);
    }
    assert.equal((await put(choices, 9999)).status, 404);
    const progress = (await json(`/api/kids/${kid.id}/progress`)).body;
    assert.deepEqual(progress.kid, saved.body);
    assert.equal(progress.level.xp, 0);
    const kids = (await json("/api/kids")).body;
    assert.deepEqual(kids.find((k: { id: number }) => k.id === kid.id).appearance, appearance);
    assert.deepEqual(store.getKid(other.id), other);
    assert.deepEqual(store.setKit(kid.id, "blue").appearance, appearance);
    assert.deepEqual(store.updateKid(kid.id, { avatar: "🐸" }).appearance, appearance);
  });

  it("returns the same response for a retried attempt and exposes reflection separately from effort", async () => {
    const kid = store.addKid("Practising", 11);
    const plan = store.getPlan("gym-basics");
    const [item] = plan.items;
    const input = {
      planId: plan.id, attemptId: "0123456789abcdef".repeat(2), warmupDone: true, cooldownDone: false, stoppedEarly: true,
      results: [{
        exerciseId: item.exerciseId, completed: true, setsDone: item.sets, practised: false,
        version: "harder", reflection: "practising", effort: null,
      }],
    };
    const post = (body: unknown) => json(`/api/kids/${kid.id}/sessions`, { method: "POST", body: JSON.stringify(body) });
    const saved = await post(input);
    assert.equal(saved.status, 201);
    assert.equal(saved.body.finished, false);
    assert.equal(saved.body.patches[0].name, "Quiet Feet");
    assert.deepEqual(await post(input), saved);
    assert.equal((await post({ ...input, warmupDone: false })).status, 409);
    const progress = (await json(`/api/kids/${kid.id}/progress`)).body;
    assert.deepEqual(progress.patches, saved.body.patches);
    assert.equal(progress.stats.totalGoodForm, 1);
    assert.equal(progress.stats.totalWorkouts, 0);
    const history = await json(`/api/parent/kids/${kid.id}/history`, { headers: { "x-parent-pin": "9999" } });
    assert.equal(history.body.length, 1);
    assert.equal(history.body[0].finished, false);
    const [result] = history.body[0].exercises;
    assert.deepEqual([result.setsDone, result.practised, result.version, result.reflection, result.effort],
      [item.sets, true, "harder", "practising", null]);
  });

  it("rejects malformed practice data without creating history", async () => {
    const kid = store.addKid("Validation", 8);
    const plan = store.getPlan("gym-basics");
    const [item] = plan.items;
    const input = { planId: plan.id, attemptId: "a".repeat(32), results: [] };
    const result = { exerciseId: item.exerciseId, completed: true, setsDone: item.sets };
    const invalid = [
      { completed: undefined }, { completed: "true" }, { practised: 1 }, { version: "fast" }, { effort: "fine" },
      { reflection: "great" }, { setsDone: -1 }, { setsDone: 0.5 }, { setsDone: item.sets + 1 }, { setsDone: undefined },
    ];
    for (const patch of [
      { results: null }, { attemptId: "x".repeat(32) }, { attemptId: "abc" }, { stoppedEarly: "no" },
      ...invalid.map((over) => ({ results: [{ ...result, ...over }] })),
    ]) {
      const res = await json(`/api/kids/${kid.id}/sessions`, { method: "POST", body: JSON.stringify({ ...input, ...patch }) });
      assert.equal(res.status, 400, JSON.stringify(patch));
    }
    assert.deepEqual(store.history(kid.id), []);
  });

  it("returns 400 for bad input and 404 for unknown things", async () => {
    assert.equal((await json("/api/kids/1/sessions", { method: "POST", body: "{bad" })).status, 400);
    assert.equal((await json("/api/plans/does-not-exist")).status, 404);
    assert.equal((await json("/api/nothing")).status, 404);
  });
});
