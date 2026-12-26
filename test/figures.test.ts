import assert from "node:assert/strict";
import { describe, it } from "node:test";
import exercises from "../content/exercises.json" with { type: "json" };
import plans from "../content/plans.json" with { type: "json" };
import presets from "../public/athlete-presets.json" with { type: "json" };
// @ts-expect-error plain browser JS module without type declarations
import { athleteFor } from "../public/js/club.js";
// @ts-expect-error plain browser JS module without type declarations
import { clubPortrait } from "../public/js/figure-art.js";
// @ts-expect-error plain browser JS module without type declarations
import { athletePreview, coachingCue, demonstration, FOOTPRINT, illustration, ILLUSTRATION_KEYS } from "../public/js/figures.js";
// @ts-expect-error plain browser JS module without type declarations
import { movement } from "../public/js/figure-poses.js";

const exercise = (id: string) => exercises.find((ex) => ex.id === id)!;
const movie = (id: string, version = "normal") => movement(exercise(id).illustration, id, version);
const strip = (id: string, version = "normal") => illustration(exercise(id).illustration, { exerciseId: id, version });
const length = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe("athlete appearance", () => {
  it("keeps the original face and saved jersey until an athlete edits their own look", () => {
    const kid = { id: 5, kit: "berry", appearance: null };
    const draft = athleteFor(kid);
    assert.deepEqual(clubPortrait(draft), clubPortrait(1));
    assert.equal(draft.kit, "berry");
    draft.hairstyle = "crop";
    draft.shortsColour = "mint";
    assert.notDeepEqual(clubPortrait(draft), clubPortrait(athleteFor(kid)));
    assert.equal(athleteFor(kid).shortsColour, "navy");
    assert.equal(athleteFor({ id: 5 }).kit, "blue");
  });

  it("shows every independent choice in the preview and both movement angles, not on the printed sheet", () => {
    const base = athleteFor({ id: 1 });
    const printed = illustration("squat", { mono: true });
    for (const [field, choices] of Object.entries(presets)) {
      const looks = Object.keys(choices).map((key) => ({ ...base, [field]: key }));
      const previews = looks.map((athlete) => athletePreview(athlete));
      assert.equal(new Set(previews).size, looks.length, field);
      const front = looks.map((athlete) => illustration("lateral-raise", { athlete }));
      const side = looks.map((athlete) => illustration("squat", { athlete }));
      assert.equal(new Set(front).size, looks.length, field);
      assert.equal(new Set(side).size, looks.length, field);
      for (const [i, athlete] of looks.entries()) {
        const { face } = clubPortrait(athlete);
        assert.ok(previews[i].includes(face) && front[i].includes(face), field);
        assert.equal(illustration("squat", { mono: true, athlete }), printed);
      }
    }
  });
});

describe("illustrated movements", () => {
  it("poses real moving joints within the stage for every planned variation", () => {
    const ids = new Set(plans.flatMap((plan) => plan.items.map((item) => item.exerciseId)));
    assert.deepEqual(ids, new Set(exercises.map((ex) => ex.id)));
    for (const id of ids) for (const version of ["normal", "easier", "harder"]) {
      const label = `${id} ${version}`;
      const clip = movie(id, version);
      const [x, y, width, height] = clip.box;
      const positions = new Set();
      for (let j = 0; j < 40; j++) {
        const p = clip.frame(clip.duration * j / 40);
        const joints = [p.hip, p.shoulder, p.head];
        for (const a of p.arms) {
          joints.push(a.elbow, a.hand);
          assert.ok(length(a.root, a.elbow) < 45 && length(a.elbow, a.hand) < 45, label);
        }
        for (const l of p.legs) {
          joints.push(l.knee, l.ankle);
          assert.ok(length(l.root, l.knee) < 60 && length(l.knee, l.ankle) < 60, label);
        }
        for (const [u, v] of joints) assert.ok(u > x && u < x + width && v > y && v < y + height, label);
        positions.add(joints.map(([u, v]) => [Math.round(u - p.hip[0]), Math.round(v - p.hip[1])]).join());
      }
      assert.ok(positions.size > 4, label);
      const still = strip(id, version);
      assert.match(still, /data-part="focus"/, label);
      assert.doesNotMatch(still, /NaN|Infinity|undefined|<animate|<script/, label);
      assert.ok(coachingCue(exercise(id), version), label);
    }
  });

  it("grounds the squat through the full rep, with the same shoe tread as the patch", () => {
    const clip = movie("bodyweight-squat");
    const up = clip.frame(0), down = clip.frame(clip.stills[1]);
    assert.ok(down.hip[0] < up.hip[0] && down.hip[1] > up.hip[1]);
    for (let i = 0; i < 2; i++) {
      assert.deepEqual(down.legs[i].ankle, up.legs[i].ankle);
      assert.equal(down.legs[i].angle, 0);
      assert.ok(down.legs[i].knee[0] > up.legs[i].knee[0]);
    }
    assert.ok(strip("bodyweight-squat").includes(FOOTPRINT));
    assert.equal(coachingCue(exercise("bodyweight-squat")), "Whole foot on the floor");
  });

  it("shows the requested equipment, support and movement rather than just changing a label", () => {
    const seated = strip("bench-row", "easier");
    assert.match(seated, /data-part="band"/);
    assert.doesNotMatch(seated, /data-part="(bench|dumbbell)"/);
    for (const id of ["db-goblet-squat", "lateral-raise", "kb-deadlift"]) {
      assert.doesNotMatch(strip(id, "easier"), /data-part="(kettlebell|dumbbell)"/);
    }
    assert.match(strip("overhead-press", "easier"), /data-part="bench"/);
    assert.match(strip("suitcase-carry", "easier"), /data-part="dumbbell"/);
    assert.match(strip("handle-push-up", "easier"), /data-part="bench"/);
    assert.doesNotMatch(strip("handle-push-up", "easier"), /data-part="handle"/);
    const knees = movie("handle-push-up").frame(0);
    const toes = movie("handle-push-up", "harder").frame(0);
    assert.ok(knees.legs[1].knee[1] > toes.legs[1].knee[1] + 20);
    const circuit = strip("mini-circuit");
    assert.ok(circuit.includes(FOOTPRINT));
    assert.match(circuit, /data-part="handle"[\s\S]*data-part="band"/);
  });

  it("sequences the drive and recovery and isolates the early drill stages", () => {
    const clip = movie("row-intervals");
    const [start, legs, body, pull, extend, upright, finish] = [0, 0.2, 0.3, 0.4, 0.54, 0.69, 0.99]
      .map((u) => clip.frame(u * clip.duration));
    const reach = (p: typeof start) => Math.round(p.arms[1].hand[0] - p.shoulder[0]);
    assert.ok(legs.hip[0] < start.hip[0]);
    assert.equal(start.lean, legs.lean);
    assert.ok(body.lean < legs.lean);
    assert.equal(reach(legs), reach(body));
    assert.ok(reach(pull) < reach(body));
    assert.equal(reach(extend), reach(start));
    assert.equal(upright.lean, start.lean);
    assert.equal(upright.hip[0], legs.hip[0]);
    assert.deepEqual(finish.hip, start.hip);
    const drill = movie("row-technique");
    const [armsOnly, swing, full] = drill.stills.map(drill.frame);
    assert.equal(armsOnly.hip[0], swing.hip[0]);
    assert.notEqual(armsOnly.lean, swing.lean);
    assert.ok(full.hip[0] > swing.hip[0]);
  });

  it("keeps equipment attached to the right moving contact points", () => {
    const bike = movie("bike-intervals"), swing = movie("kb-swing"), row = movie("bench-row");
    const start = bike.frame(0);
    for (const u of [0.25, 0.5, 0.75]) {
      const riding = bike.frame(bike.duration * u);
      assert.deepEqual(riding.hip, start.hip);
      for (const i of [0, 1]) {
        assert.notDeepEqual(riding.pedals[i], start.pedals[i]);
        const distance = length(riding.pedals[i], riding.legs[i].ankle);
        assert.ok(Math.abs(distance - length(start.pedals[i], start.legs[i].ankle)) < 0.01);
      }
      const pulling = row.frame(row.duration * u);
      assert.deepEqual(pulling.weights[0][0], pulling.arms[1].hand);
      assert.deepEqual(pulling.arms[0].hand, row.frame(0).arms[0].hand);
    }
    const [back, forward] = swing.stills.map(swing.frame);
    assert.ok(back.bell[0][0] < back.legs[1].knee[0] && forward.bell[0][0] > forward.shoulder[0]);
    assert.ok(back.bell[1] > 0 && forward.bell[1] < 0);
    assert.ok(forward.bell[0][1] >= forward.shoulder[1]);
  });

  it("mirrors per-side holds and never assumes a custom exercise is a starter squat", () => {
    for (const id of ["single-leg-balance", "side-plank", "suitcase-carry"]) {
      const key = exercise(id).illustration;
      assert.notEqual(illustration(key, { side: "left" }), illustration(key, { side: "right" }));
    }
    const custom = { ...exercise("bodyweight-squat"), id: "our-choice", cues: ["Our cue"] };
    assert.equal(coachingCue(custom), "Our cue");
    assert.equal(coachingCue({ ...custom, id: "bodyweight-squat" }), "Our cue");
    assert.doesNotMatch(illustration("squat", { exerciseId: custom.id, version: "easier" }), /data-part="chair"/);
    const bad = '</title><script>alert("oops")</script>';
    assert.doesNotMatch(illustration("__proto__", { title: bad }), /<script|data-part="jersey"/);
    assert.doesNotMatch(illustration("squat", { title: bad, athlete: bad }), /<script/);
    for (const key of ILLUSTRATION_KEYS) {
      const mono = illustration(key, { mono: true });
      assert.match(mono, /data-part="jersey"/);
      assert.doesNotMatch(mono, /var\(|#ffda54|#75edc0/);
    }
  });

  it("keeps the lifted pose on screen during a timed side plank instead of repeating the release", () => {
    const learned = strip("side-plank");
    const held = illustration("side-plank", { exerciseId: "side-plank", hold: true });
    const jerseys = (svg: string) => [...svg.matchAll(/data-part="jersey" transform="([^"]+)"/g)].map((m) => m[1]);
    const [setup, lift] = jerseys(learned);
    assert.notEqual(setup, lift);
    assert.deepEqual(jerseys(held), [lift]);
  });
});

it("owns one cancellable clock and supports pause, resume, replay and half speed", (t) => {
  class Node {
    children: Node[] = [];
    attrs: Record<string, string> = {};
    append(node: Node) { this.children.push(node); }
    setAttribute(name: string, value: string) { this.attrs[name] = value; }
  }
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  const browser = {
    document: { createElementNS: () => new Node() },
    requestAnimationFrame(fn: FrameRequestCallback) { frames.set(++id, fn); return id; },
    cancelAnimationFrame(id: number) { frames.delete(id); },
  };
  Object.assign(globalThis, browser);
  t.after(() => { for (const key of Object.keys(browser)) Reflect.deleteProperty(globalThis, key); });
  const tick = (time: number) => {
    assert.equal(frames.size, 1);
    const fn = frames.get(id)!;
    frames.delete(id);
    fn(time);
  };
  const player = demonstration(exercise("bodyweight-squat"));
  const snapshot = () => JSON.stringify(player.element);
  const start = snapshot();
  tick(0);
  tick(500);
  const midway = snapshot();
  assert.notEqual(start, midway);
  player.pause();
  assert.equal(frames.size, 0);
  player.play();
  player.play();
  tick(5000);
  assert.equal(snapshot(), midway);
  player.replay();
  assert.equal(snapshot(), start);
  player.setSlow(true);
  tick(5050);
  tick(6050);
  assert.equal(snapshot(), midway);
  player.destroy();
  player.play();
  player.replay();
  assert.equal(frames.size, 0);
});
