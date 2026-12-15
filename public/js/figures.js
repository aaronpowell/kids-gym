// Original stick-figure line drawings, generated from simple joint angles.
// Angles are degrees: 0 = straight down, 90 = forward (right), 180 = up, -90 = back (left).

const L = { torso: 44, neck: 5, head: 10, upper: 22, fore: 20, thigh: 27, shin: 27, foot: 8 };
const W = 200;
const H = 160;
const GROUND = 150;

const rad = (a) => (a * Math.PI) / 180;
const dir = (a, len) => [Math.sin(rad(a)) * len, Math.cos(rad(a)) * len];
const add = (p, v) => [p[0] + v[0], p[1] + v[1]];
const f = (n) => Math.round(n * 10) / 10;

function solve(pose) {
  const hip = [0, 0];
  const sh = add(hip, dir(pose.torso, L.torso));
  const head = add(sh, dir(pose.torso + (pose.head || 0), L.neck + L.head));
  const arms = pose.arms.map(([u, fa], i) => {
    const base = pose.front ? add(sh, [i ? 11 : -11, 4]) : sh;
    const e = add(base, dir(u, L.upper));
    return { base, e, h: add(e, dir(fa, L.fore)) };
  });
  const legs = pose.legs.map(([t, s], i) => {
    const base = pose.front ? add(hip, [i ? 7 : -7, 0]) : hip;
    const k = add(base, dir(t, L.thigh));
    const a = add(k, dir(s, L.shin));
    const footAngle = pose.feet ? pose.feet[i] : s + 90;
    const toe = pose.front ? add(a, [i ? 5 : -5, 0]) : add(a, dir(footAngle, L.foot));
    return { base, k, a, toe };
  });
  return { hip, sh, head, arms, legs };
}

function allPoints(j) {
  return [j.hip, j.sh, j.head, ...j.arms.flatMap((a) => [a.e, a.h]), ...j.legs.flatMap((l) => [l.k, l.a, l.toe])];
}

function translate(j, dx, dy) {
  const t = (p) => [p[0] + dx, p[1] + dy];
  return {
    hip: t(j.hip),
    sh: t(j.sh),
    head: t(j.head),
    arms: j.arms.map((a) => ({ base: t(a.base), e: t(a.e), h: t(a.h) })),
    legs: j.legs.map((l) => ({ base: t(l.base), k: t(l.k), a: t(l.a), toe: t(l.toe) })),
  };
}

function place(pose) {
  const raw = solve(pose);
  let groundRel = pose.ground;
  if (groundRel === undefined) {
    const pad = pose.handPad || 0;
    const ys = [
      ...raw.legs.flatMap((l) => [l.k[1], l.a[1] + 2, l.toe[1] + 2]),
      ...raw.arms.map((a) => a.h[1] + pad),
    ];
    groundRel = Math.max(...ys);
  }
  const xs = allPoints(raw).map((p) => p[0]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  return translate(raw, W / 2 - cx + (pose.dx || 0), GROUND - groundRel);
}

const line = (a, b, cls) => `<line class="${cls}" x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;
const poly = (pts, cls) => `<polyline class="${cls}" points="${pts.map((p) => `${f(p[0])},${f(p[1])}`).join(" ")}"/>`;

function figure(j, pose) {
  const limb = (pts, far) => poly(pts, far ? "fig-far" : "fig");
  const arm = (a, far) => limb([a.base, a.e, a.h], far);
  const leg = (l, far) => limb([l.base, l.k, l.a, l.toe], far);
  const parts = [];
  // In front view both sides are equally visible.
  const farFlag = !pose.front;
  parts.push(leg(j.legs[0], farFlag), arm(j.arms[0], farFlag));
  if (pose.front) {
    parts.push(line(j.arms[0].base, j.arms[1].base, "fig"), line(j.legs[0].base, j.legs[1].base, "fig"));
  }
  parts.push(line(j.hip, j.sh, "fig fig-torso"));
  parts.push(`<circle class="fig-head" cx="${f(j.head[0])}" cy="${f(j.head[1])}" r="${L.head}"/>`);
  parts.push(leg(j.legs[1], false), arm(j.arms[1], false));
  return parts.join("");
}

// ---------- props ----------
const P = {
  ground: () => line([6, GROUND], [W - 6, GROUND], "prop-ground"),
  dumbbell(h) {
    return `<g class="prop">${line([h[0] - 8, h[1]], [h[0] + 8, h[1]], "prop-bar")}<rect x="${f(h[0] - 12)}" y="${f(h[1] - 6)}" width="5" height="12" rx="1"/><rect x="${f(h[0] + 7)}" y="${f(h[1] - 6)}" width="5" height="12" rx="1"/></g>`;
  },
  dumbbellUp(h) {
    return `<g class="prop">${line([h[0], h[1] - 8], [h[0], h[1] + 8], "prop-bar")}<rect x="${f(h[0] - 6)}" y="${f(h[1] - 12)}" width="12" height="5" rx="1"/><rect x="${f(h[0] - 6)}" y="${f(h[1] + 7)}" width="12" height="5" rx="1"/></g>`;
  },
  kettlebell(cx, top) {
    return `<g class="prop"><path class="prop-line" d="M${f(cx - 6)} ${f(top + 9)} Q${f(cx - 6)} ${f(top)} ${f(cx)} ${f(top)} Q${f(cx + 6)} ${f(top)} ${f(cx + 6)} ${f(top + 9)}"/><circle class="prop-fill" cx="${f(cx)}" cy="${f(top + 17)}" r="10"/></g>`;
  },
  kbFloor(cx) {
    return P.kettlebell(cx, GROUND - 27);
  },
  handle(h) {
    return `<g class="prop"><path class="prop-fill" d="M${f(h[0] - 9)} ${GROUND} L${f(h[0] - 4)} ${f(h[1] + 2)} L${f(h[0] + 4)} ${f(h[1] + 2)} L${f(h[0] + 9)} ${GROUND} Z"/>${line([h[0] - 6, h[1] + 1], [h[0] + 6, h[1] + 1], "prop-bar")}</g>`;
  },
  band(points) {
    return poly(points, "prop-band");
  },
  bench(x1, x2, top) {
    return `<g class="prop"><rect class="prop-fill" x="${f(x1)}" y="${f(top)}" width="${f(x2 - x1)}" height="7" rx="2"/>${line([x1 + 8, top + 7], [x1 + 8, GROUND], "prop-line")}${line([x2 - 8, top + 7], [x2 - 8, GROUND], "prop-line")}</g>`;
  },
  step(x, top) {
    return `<rect class="prop prop-fill" x="${f(x - 18)}" y="${f(top)}" width="40" height="${f(GROUND - top)}" rx="2"/>`;
  },
  rower(j) {
    const foot = j.legs[1].a;
    const railY = GROUND - 8;
    const fly = [foot[0] + 26, foot[1] - 4];
    const hand = j.arms[1].h;
    return `<g class="prop">${line([fly[0] - 150, railY], [fly[0] + 6, railY], "prop-line")}${line([fly[0] - 146, railY], [fly[0] - 146, GROUND], "prop-line")}${line([fly[0], fly[1]], [fly[0] + 6, GROUND], "prop-line")}<circle class="prop-fill" cx="${f(fly[0])}" cy="${f(fly[1])}" r="13"/>${line([foot[0] - 2, foot[1] - 10], [foot[0] + 4, railY], "prop-line")}<rect class="prop-fill" x="${f(j.hip[0] - 12)}" y="${f(j.hip[1] + 4)}" width="24" height="5" rx="2"/>${line([j.hip[0], j.hip[1] + 9], [j.hip[0], railY], "prop-line")}${line(hand, fly, "prop-chain")}${line([hand[0], hand[1] - 6], [hand[0], hand[1] + 6], "prop-bar")}</g>`;
  },
  bike(j) {
    const seat = [j.hip[0], j.hip[1] + 6];
    const crank = [j.hip[0] + 14, j.hip[1] + 36];
    const bar = j.arms[1].h;
    const fly = [bar[0] + 4, crank[1] + 4];
    return `<g class="prop">${line([seat[0] - 10, seat[1]], [seat[0] + 10, seat[1]], "prop-bar")}${line(seat, crank, "prop-line")}${line(crank, [bar[0] - 6, bar[1] + 8], "prop-line")}${line([bar[0] - 6, bar[1] + 8], bar, "prop-line")}${line([bar[0] - 4, bar[1]], [bar[0] + 8, bar[1]], "prop-bar")}<circle class="prop-fill" cx="${f(fly[0])}" cy="${f(fly[1])}" r="18"/>${line([crank[0] - 14, GROUND], [fly[0] + 18, GROUND], "prop-bar")}${line(crank, [crank[0] - 4, GROUND], "prop-line")}<circle class="prop-line" cx="${f(crank[0])}" cy="${f(crank[1])}" r="9"/></g>`;
  },
  rope(h, up) {
    const y = h[1];
    const d = up
      ? `M${f(h[0])} ${f(y)} C${f(h[0] + 18)} ${f(y - 22)} ${f(h[0] + 30)} ${f(y - 18)} ${f(h[0] + 42)} ${f(GROUND - 24)} S${f(h[0] + 74)} ${f(GROUND - 14)} ${W - 6} ${GROUND - 4}`
      : `M${f(h[0])} ${f(y)} C${f(h[0] + 18)} ${f(y + 14)} ${f(h[0] + 30)} ${f(GROUND - 40)} ${f(h[0] + 46)} ${f(GROUND - 34)} S${f(h[0] + 74)} ${f(GROUND - 6)} ${W - 6} ${GROUND - 4}`;
    return `<path class="prop-band" d="${d}"/>`;
  },
  levelLine(j) {
    const y = j.arms[0].base[1];
    return line([j.arms[0].base[0] - 24, y], [j.arms[1].base[0] + 24, y], "prop-guide");
  },
  haloArrow(j) {
    const [x, y] = j.head;
    return `<path class="prop-guide" d="M${f(x - 20)} ${f(y + 4)} A22 12 0 1 1 ${f(x + 20)} ${f(y + 6)}"/><path class="prop-arrowhead" d="M${f(x + 20)} ${f(y + 6)} l-7 -2 m7 2 l1 -7"/>`;
  },
};

// ---------- poses ----------
const stand = (extra = {}) => ({ torso: 180, arms: [[-6, -6], [6, 6]], legs: [[-3, -3], [3, 3]], ...extra });
const squatLegs = [[76, -16], [80, -14]];
const frontStand = (arms) => ({ front: true, torso: 180, arms, legs: [[-4, -4], [4, 4]] });

const frame = (pose, props = () => "", under = () => "") => ({ pose, props, under });

const ILLUSTRATIONS = {
  squat: [
    frame(stand({ arms: [[86, 88], [90, 90]] })),
    frame({ torso: 145, head: 10, arms: [[92, 92], [88, 88]], legs: squatLegs }),
  ],
  "goblet-squat": [
    frame(stand({ arms: [[18, 165], [22, 165]] }), (j) => P.dumbbellUp(j.arms[1].h)),
    frame({ torso: 150, head: 8, arms: [[0, 145], [4, 145]], legs: squatLegs }, (j) => P.dumbbellUp(j.arms[1].h)),
  ],
  "kb-goblet-squat": [
    frame(stand({ arms: [[18, 165], [22, 165]] }), (j) => P.kettlebell(j.arms[1].h[0] + 2, j.arms[1].h[1] - 4)),
    frame({ torso: 150, head: 8, arms: [[0, 145], [4, 145]], legs: squatLegs }, (j) => P.kettlebell(j.arms[1].h[0] + 2, j.arms[1].h[1] - 4)),
  ],
  "push-up-knees": [
    frame({ torso: 133, head: -10, arms: [[2, 2], [0, 0]], legs: [[-47, -90], [-47, -90]], feet: [-30, -30], handPad: 7 }, (j) => P.handle(j.arms[1].h)),
    frame({ torso: 100, head: -5, arms: [[-138, 20], [-140, 22]], legs: [[-80, -90], [-80, -90]], feet: [-30, -30], handPad: 7 }, (j) => P.handle(j.arms[1].h)),
  ],
  "plank-high": [
    frame({ torso: 115, head: -8, arms: [[2, 2], [0, 0]], legs: [[-65, -65], [-65, -65]], handPad: 7 }, (j) => P.handle(j.arms[1].h)),
  ],
  plank: [frame({ torso: 98, head: -5, arms: [[0, 90], [2, 92]], legs: [[-82, -82], [-82, -82]] })],
  "glute-bridge": [
    frame({ torso: -90, head: 0, arms: [[92, 90], [92, 90]], legs: [[140, -15], [140, -15]], ground: 9 }),
    frame({ torso: -60, head: -35, arms: [[80, 92], [80, 92]], legs: [[95, -5], [95, -5]], ground: 31 }),
  ],
  "dead-bug": [
    frame({ torso: -90, head: 0, arms: [[178, 178], [182, 182]], legs: [[178, 90], [182, 90]], ground: 9 }),
    frame({ torso: -90, head: 0, arms: [[178, 178], [-100, -100]], legs: [[178, 90], [100, 98]], ground: 9 }),
  ],
  "side-plank": [
    frame({ torso: 103, head: 0, arms: [[180, 180], [0, 90]], legs: [[-73, -73], [-73, -73]], feet: [180, 180], ground: 16 }),
  ],
  "bird-dog": [
    frame({ torso: 108, head: -10, arms: [[12, 12], [15, 15]], legs: [[3, -90], [0, -90]], feet: [-30, -30] }),
    frame({ torso: 108, head: -10, arms: [[12, 12], [100, 100]], legs: [[-85, -85], [0, -90]], feet: [-30, -30], ground: 27 }),
  ],
  bike: [frame({ torso: 160, head: -10, arms: [[58, 78], [60, 80]], legs: [[40, 10], [75, -10]], ground: 64 }, () => "", (j) => P.bike(j))],
  row: [
    frame({ torso: 150, head: -15, arms: [[80, 82], [80, 80]], legs: [[130, 50], [130, 50]], ground: 18, dx: -20 }, () => "", (j) => P.rower(j)),
    frame({ torso: 200, head: -15, arms: [[-25, 92], [-20, 95]], legs: [[90, 90], [90, 90]], ground: 18, dx: -10 }, () => "", (j) => P.rower(j)),
  ],
  "band-row": [
    frame({ torso: 180, arms: [[51, 51], [51, 51]], legs: [[95, 85], [95, 85]], feet: [180, 180], ground: 6 }, (j) => P.band([j.arms[1].h, j.legs[1].toe, j.arms[0].h])),
    frame({ torso: 180, arms: [[-20, 85], [-20, 85]], legs: [[95, 85], [95, 85]], feet: [180, 180], ground: 6 }, (j) => P.band([j.arms[1].h, j.legs[1].toe])),
  ],
  "band-pull-apart": [
    frame(stand({ arms: [[88, 88], [90, 90]] }), (j) => P.band([[j.arms[1].h[0] - 2, j.arms[1].h[1] - 5], [j.arms[1].h[0] + 4, j.arms[1].h[1]], [j.arms[1].h[0] - 2, j.arms[1].h[1] + 5]])),
    frame(frontStand([[-90, -90], [90, 90]]), (j) => P.band([j.arms[0].h, [j.sh[0], j.sh[1] + 8], j.arms[1].h])),
  ],
  "band-press": [
    frame({ torso: 180, arms: [[-35, 95], [-30, 95]], legs: [[-12, -6], [14, 6]] }, (j) => P.band([j.arms[1].h, [j.sh[0] - 8, j.sh[1] + 10], j.arms[0].h])),
    frame({ torso: 180, arms: [[88, 88], [90, 90]], legs: [[-12, -6], [14, 6]] }, (j) => P.band([j.arms[1].h, [j.sh[0] - 8, j.sh[1] + 10]])),
  ],
  "lateral-raise": [
    frame(frontStand([[-10, -6], [10, 6]]), (j) => P.dumbbellUp(j.arms[0].h) + P.dumbbellUp(j.arms[1].h)),
    frame(frontStand([[-86, -96], [86, 96]]), (j) => P.dumbbell(j.arms[0].h) + P.dumbbell(j.arms[1].h)),
  ],
  "overhead-press": [
    frame(frontStand([[-40, 180], [40, 180]]), (j) => P.dumbbell(j.arms[0].h) + P.dumbbell(j.arms[1].h)),
    frame(frontStand([[-172, -178], [172, 178]]), (j) => P.dumbbell(j.arms[0].h) + P.dumbbell(j.arms[1].h)),
  ],
  "farmers-walk": [
    frame({ torso: 180, arms: [[-4, -4], [4, 4]], legs: [[-18, -26], [20, 8]] }, (j) => P.dumbbell(j.arms[1].h)),
    frame({ torso: 180, arms: [[4, 4], [-4, -4]], legs: [[20, 8], [-18, -26]] }, (j) => P.dumbbell(j.arms[1].h)),
  ],
  "suitcase-carry": [
    frame(frontStand([[-6, -4], [14, 14]]), (j) => P.kettlebell(j.arms[0].h[0], j.arms[0].h[1] - 2) + P.levelLine(j)),
  ],
  "kb-deadlift": [
    frame({ torso: 105, head: -5, arms: [[-15, -15], [-15, -15]], legs: [[60, -10], [60, -10]] }, (j) => P.kbFloor(j.arms[1].h[0])),
    frame(stand({ arms: [[0, 0], [2, 2]] }), (j) => P.kettlebell(j.arms[1].h[0], j.arms[1].h[1] - 2)),
  ],
  "kb-swing": [
    frame({ torso: 115, head: -10, arms: [[-45, -45], [-45, -45]], legs: [[60, -10], [60, -10]] }, (j) => P.kettlebell(j.arms[1].h[0], j.arms[1].h[1] - 2)),
    frame(stand({ arms: [[88, 88], [90, 90]] }), (j) => P.kettlebell(j.arms[1].h[0] + 4, j.arms[1].h[1] - 2)),
  ],
  "kb-halo": [
    frame(frontStand([[20, 150], [-20, -150]]), (j) => P.kettlebell(j.sh[0], j.arms[1].h[1] - 6)),
    frame(frontStand([[-150, 120], [150, -120]]), (j) => P.haloArrow(j), (j) => P.kettlebell(j.head[0], j.head[1] - 20)),
  ],
  "bench-row": [
    frame({ torso: 105, head: -10, arms: [[0, 0], [25, 25]], legs: [[-10, -5], [0, -90]], feet: [80, -30], ground: 56 }, (j) => P.dumbbell(j.arms[0].h), (j) => P.bench(j.legs[1].a[0] - 14, j.arms[1].h[0] + 16, j.arms[1].h[1] + 1)),
    frame({ torso: 105, head: -10, arms: [[-150, 10], [25, 25]], legs: [[-10, -5], [0, -90]], feet: [80, -30], ground: 56 }, (j) => P.dumbbell(j.arms[0].h), (j) => P.bench(j.legs[1].a[0] - 14, j.arms[1].h[0] + 16, j.arms[1].h[1] + 1)),
  ],
  "step-up": [
    frame({ torso: 170, arms: [[-15, -5], [15, 25]], legs: [[0, 0], [70, -10]], ground: 56 }, () => "", (j) => P.step(j.legs[1].a[0] + 4, j.legs[1].a[1] + 2)),
    frame({ torso: 180, arms: [[15, 25], [-15, -5]], legs: [[80, 0], [0, 0]], ground: 74 }, () => "", (j) => P.step(j.legs[1].a[0] + 4, j.legs[1].a[1] + 2)),
  ],
  balance: [frame({ torso: 180, arms: [[60, 75], [65, 80]], legs: [[0, 0], [90, 0]] })],
  "battle-rope": [
    frame({ torso: 160, head: -10, arms: [[60, 100], [65, 105]], legs: [[50, -20], [55, -18]], dx: -40 }, (j) => P.rope(j.arms[1].h, true)),
    frame({ torso: 160, head: -10, arms: [[30, 50], [35, 55]], legs: [[50, -20], [55, -18]], dx: -40 }, (j) => P.rope(j.arms[1].h, false)),
  ],
  circuit: [
    frame({ torso: 145, head: 10, arms: [[92, 92], [88, 88]], legs: squatLegs }),
    frame({ torso: 133, head: -10, arms: [[2, 2], [0, 0]], legs: [[-47, -90], [-47, -90]], feet: [-30, -30], handPad: 7 }, (j) => P.handle(j.arms[1].h)),
    frame(frontStand([[-90, -90], [90, 90]]), (j) => P.band([j.arms[0].h, [j.sh[0], j.sh[1] + 8], j.arms[1].h])),
  ],
};

export const ILLUSTRATION_KEYS = Object.keys(ILLUSTRATIONS).sort();

function renderFrame(fr, offsetX) {
  const j = place(fr.pose);
  return `<g transform="translate(${offsetX} 0)">${P.ground()}${fr.under(j)}${figure(j, fr.pose)}${fr.props(j)}</g>`;
}

const ARROW_W = 30;

/** Returns an SVG string for the named illustration (start → finish frames). */
export function illustration(key, { title = "" } = {}) {
  const frames = ILLUSTRATIONS[key] || ILLUSTRATIONS.squat;
  const width = frames.length * W + (frames.length - 1) * ARROW_W;
  const parts = frames.map((fr, i) => {
    const x = i * (W + ARROW_W);
    const arrow =
      i > 0 ? `<path class="fig-arrow" d="M${x - ARROW_W + 6} ${H / 2} h${ARROW_W - 14} m-7 -7 l7 7 l-7 7"/>` : "";
    return arrow + renderFrame(fr, x);
  });
  const label = title ? `<title>${title.replace(/[<&>]/g, "")}</title>` : "";
  return `<svg class="illustration" viewBox="0 0 ${width} ${H}" role="img" xmlns="http://www.w3.org/2000/svg">${label}${parts.join("")}</svg>`;
}
