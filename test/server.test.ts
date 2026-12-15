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

  it("returns 400 for bad input and 404 for unknown things", async () => {
    assert.equal((await json("/api/kids/1/sessions", { method: "POST", body: "{bad" })).status, 400);
    assert.equal((await json("/api/plans/does-not-exist")).status, 404);
    assert.equal((await json("/api/nothing")).status, 404);
  });
});
