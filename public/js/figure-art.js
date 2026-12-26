import presets from "../athlete-presets.json" with { type: "json" };

// Tread cut-outs are transparent, so the patch and the floor marker can
// share this single-colour trainer sole. Coordinates: 0 0 24 36.
export const FOOTPRINT = `<path fill="currentColor" stroke="none" fill-rule="evenodd" d="
  M12 1C5 1 2 6 2 12c0 5 3 8 4 12l.5 6c.3 3 3 5 7 5 4.8 0 7-3 6.5-7l-.8-6C19 18 22 15 22 11 22 5 18 1 12 1Z
  M5 8l7-4 7 4-1 2-6-3-6 3Z M5 13l7-4 7 4-1 2-6-3-6 3Z M7 18l5-3 5 3-.6 2-4.4-2.3L8 20Z
  M9 23l8-1 .2 2-8 1Z M9 28l8.3-1 .2 2-8.3 1Z"/>`;

const cast = [
  { skinTone: "warm", hairstyle: "sweep", hairColour: "midnight" },
  { skinTone: "brown", hairstyle: "curls", hairColour: "black" },
  { skinTone: "light", hairstyle: "bun", hairColour: "auburn" },
];
const kits = Object.keys(presets.kit);

// The original three faces and four jerseys rotated independently by profile ID.
export function defaultAthlete(index) {
  const i = Number.isInteger(index) && index >= 0 ? index : 0;
  return {
    ...cast[i % cast.length], eyeColour: "navy", kit: kits[i % kits.length],
    shortsColour: "navy", glasses: "none", headband: "mint",
  };
}

const colour = {
  ink: "#10284b", shorts: presets.shortsColour.navy.colour, mint: "#75edc0",
  metal: "#afcee5", white: "#ffffff", gold: "#ffda54",
};
const blackAndWhite = {
  ink: "#111", kit: "#ccc", shorts: "#505050", mint: "#eee", metal: "#ccc", white: "#fff", gold: "#fff",
  skin: "#fff", shadow: "#dadada", hair: "#333", shine: "#777", blush: "#ccc",
  hairstyle: "sweep", eye: "#111", band: "#eee", glasses: "none", shortsShadow: "#111",
};

function athleteColours(athlete) {
  const a = athlete && typeof athlete === "object" ? athlete : defaultAthlete(athlete);
  const skin = presets.skinTone[a.skinTone];
  const hair = presets.hairColour[a.hairColour];
  const shorts = presets.shortsColour[a.shortsColour];
  return {
    ...colour, skin: skin.colour, shadow: skin.shadow, blush: skin.blush,
    hairstyle: a.hairstyle, hair: hair.colour, shine: hair.shine, eye: presets.eyeColour[a.eyeColour].colour,
    band: presets.headband[a.headband].colour, glasses: a.glasses,
    kit: presets.kit[a.kit].colour, shorts: shorts.colour, shortsShadow: shorts.shadow,
  };
}

const round = (n) => Math.round(n * 100) / 100;
const point = ([x, y]) => `${round(x)} ${round(y)}`;
const path = (d, fill, stroke = "none", width = 0) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const line = (d, stroke, width = 3) => path(d, "none", stroke, width);
const circle = (x, y, r, fill, stroke = "none", width = 0) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const group = (attrs, content) => `<g ${attrs}>${content}</g>`;
const box = (x, y, w, h, r, fill, stroke, width = 3) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const at = (origin, rotate = 0, sx = 1, sy = sx) =>
  `translate(${point(origin)}) rotate(${round(rotate)}) scale(${round(sx)} ${round(sy)})`;
const angle = (from, to) => Math.atan2(from[0] - to[0], to[1] - from[1]) * 180 / Math.PI;
const bone = (a, b, length) => at(a, angle(a, b), 1, Math.hypot(b[0] - a[0], b[1] - a[1]) / length);

function glasses(c, front) {
  if (c.glasses === "none") return "";
  const lens = (x) => c.glasses === "round"
    ? circle(x, 1, 7.5, "none", c.ink, 2.2)
    : box(x - 8, -5.5, 16, 13, 3.5, "none", c.ink, 2.2);
  return front
    ? lens(-10) + lens(10) + line("M-2 -1Q0 -3 2 -1M-18 -1l-5 -2M18 -1l5 -2", c.ink, 2.4)
    : lens(13) + line("M5 0L-14 -2M21 0l2 1", c.ink, 2.4);
}

function portrait(c, front, closed) {
  const { ink, skin, shadow, hair, shine, blush, white, hairstyle } = c;
  const outline = (d, fill) => path(d, fill, ink, 3);
  const head = front
    ? "M-22 -7C-20 -32 20 -32 22 -7L22 1C22 16 12 24 0 24S-22 16 -22 1Z"
    : "M-21 -5C-20 -29 18 -31 22 -8L22 -2Q22 1 26 4Q29 8 22 9C21 21 10 26 -2 23Q-18 20 -21 -5Z";
  const ears = front
    ? circle(-21, 4, 6, skin, ink, 2.7) + circle(21, 4, 6, skin, ink, 2.7)
    : "";
  const eye = (x) => {
    if (closed) return line(`M${x - 3} 2q3 3 6 0`, ink, 2.4);
    const iris = c.eye === ink
      ? `<ellipse cx="${x}" cy="1" rx="2.9" ry="4.2" fill="${ink}"/>`
      : circle(x, 1, 4.4, white) + circle(x, 1, 3.8, c.eye) + circle(x, 1, 1.9, ink);
    return iris + circle(x + 0.8, -0.5, 1.05, white);
  };
  const features = front
    ? line("M-14 -6q4 -3 8 -1 M6 -7q4 -2 8 1", ink, 2.3) + eye(-10) + eye(10) +
      line("M-16 8h4M12 8h4", blush, 3) + line("M-6 12Q0 19 6 12", ink, 2.5)
    : line("M6 -6q5 -4 10 -1", ink, 2.5) + eye(12) +
      line("M0 8h5", blush, 3.6) + line("M9 13q4 4 10 0", ink, 2.5);
  let back = "";
  if (hairstyle === "bun") {
    back = circle(-19, -24, 14, hair, ink, 3) + line("M-28 -26q0 -6 8 -7", shine, 3.2);
  } else if (hairstyle === "puffs") {
    const puff = outline("M-16 -13Q-25 -7 -30 -14Q-40 -18 -34 -26Q-35 -35 -27 -34Q-20 -42 -13 -34Q-5 -31 -9 -23Z", hair) +
      line("M-30 -25q0 -6 6 -5", shine, 3);
    back = puff + group('transform="scale(-1 1)"', puff);
  }
  const styles = {
    sweep: outline("M-23 0Q-30 -11 -23 -23L-27 -26Q-22 -29 -16 -28L-18 -34Q-11 -31 -5 -32Q6 -38 17 -31Q23 -27 28 -28Q29 -19 19 -15L-13 -14L-16 -2Z", hair) +
      line("M-13 -23Q-2 -31 9 -27M14 -25l4 1", shine, 3.4),
    curls: outline("M-23 1C-30 -1 -32 -7 -28 -12C-34 -18 -30 -27 -24 -27C-25 -34 -17 -38 -11 -35Q-3 -44 6 -36C13 -41 23 -36 22 -30C30 -29 32 -18 26 -15Q30 -9 23 -5L18 -15L-16 -12L-17 2Z", hair) +
      line("M-20 -25q0 -7 7 -5M-7 -30q3 -5 9 -2M11 -30q5 -2 6 3", shine, 3.5),
    bun: outline("M-23 3Q-31 -17 -18 -27C-11 -37 15 -37 21 -26Q28 -17 24 -8Q19 -10 14 -20C8 -12 2 -10 -5 -10L-1 -17Q-13 -14 -16 -2Z", hair) +
      line("M-14 -21q7 -9 20 -7M8 -24l3 -1", shine, 3),
    crop: outline("M-22 -2Q-27 -28 0 -29Q26 -28 22 -3L17 -6L15 -16Q2 -13 -15 -16L-17 -4Z", hair) +
      line("M-13 -22l4 -2M-3 -23l3 -2M6 -23l3 -1", shine, 2.8),
    puffs: outline("M-22 -2Q-28 -29 0 -31Q28 -29 22 -2L18 -6Q8 -8 0 -20Q-8 -9 -18 -7Z", hair) +
      line("M-15 -18q7 -3 10 -7M6 -25l6 6", shine, 3),
  };
  const band = c.band ? outline("M-24 -14Q-3 -21 23 -15L24 -9Q2 -14 -24 -7Z", c.band) +
    line("M-15 -13l3 -.5", white, 2.6) : "";
  const ear = front ? "" :
    path("M-13 -2C-24 -11 -29 8 -16 10L-12 9", skin, ink, 2.7) + line("M-19 2q4 -1 4 3", shadow, 2);
  return back + ears + outline(head, skin) +
    path("M-19 -8Q-16 19 4 22Q-16 23 -19 -8", shadow) + features +
    styles[hairstyle] + band + glasses(c, front) + ear;
}

export function clubPortrait(athlete) {
  const colours = athleteColours(athlete);
  return { face: portrait(colours, true, false), skin: colours.skin, shade: colours.shadow };
}

function jersey(c, front) {
  const { ink, kit, mint, white, skin, shadow } = c;
  const shape = front
    ? "M-25 -67Q-14 -71 0 -71Q15 -70 25 -67L21 -23L24 -6Q3 -1 -24 -6L-21 -22Z"
    : "M-20 -58Q-17 -71 -4 -71Q15 -72 19 -60Q24 -47 17 -30L21 -6Q6 -1 -22 -6Q-18 -28 -20 -58Z";
  const bolt = path("M0 -53L-8 -39H-1L-4 -29L9 -45H2L6 -53Z", white);
  return path(shape, kit, ink, 3) +
    group('opacity=".22"', path("M-18 -54Q-15 -19 17 -7Q1 -3 -20 -7L-18 -24Z", ink)) +
    line("M-15 -38L-14 -20L-16 -10", mint, 3.5) +
    line("M-17 -9Q0 -6 16 -9", mint, 2) +
    group(`transform="translate(${front ? 0 : 8} 0)"`, bolt) +
    path("M-13 -68Q-12 -59 0 -56Q10 -60 13 -68", mint, ink, 2.5) +
    path("M-8 -83L8 -83L9 -68Q1 -58 -9 -68Z", skin, ink, 2.7) +
    path("M-7 -79H7V-72Q1 -69 -7 -70Z", shadow);
}

function uniform(c, far) {
  const { ink, shorts, kit, mint, metal, white } = c;
  const skin = far ? c.shadow : c.skin;
  const trim = far ? metal : white;
  const fabric = far ? c.shortsShadow : shorts;
  const edge = (d, fill) => path(d, fill, ink, 3);
  const thigh = "M-13 1Q-14 28 -9 54C-8 66 8 66 9 54Q14 23 13 1Z";
  const forearm = "M-7.2 0Q-9 10 -5.8 32Q-5 42 0 42Q6 42 6 33Q9 12 7.2 0C7 -10 -7 -10 -7.2 0Z";
  return {
    // Paint the outside contour first and overpaint the shared joint in
    // skin. This keeps the elbows and knees seamless when deeply bent.
    thighOutline: edge(thigh, skin),
    shin: edge("M-9 0Q-11 15 -8 24L-6.6 51Q-5 59 0 59Q6 58 6.6 51Q7 30 9.5 19L9 0C9 -12 -9 -12 -9 0Z", skin) +
      edge("M-9 27Q0 29 9 27L7 54H-7Z", trim) +
      line("M-7 33Q0 35 7 33", kit, 3) + line("M-6.8 38Q0 40 6.8 38", mint, 2.4),
    thigh: path(thigh, skin) +
      edge("M-13 -6Q-18 4 -15 20L-15 34Q-2 38 14 34L13 -5Q0 -12 -13 -6Z", fabric) +
      line("M-10 4L-11 26L-8 31", mint, 3.5) + line("M-12 30Q-1 34 12 30", trim, 2.3),
    trainer: edge("M-10 -4Q-9 -8 -4 -5Q3 -2 7 -7Q10 -10 14 -4Q17 0 23 1Q30 2 28 11Q23 15 -9 13Q-12 8 -10 -4Z", trim) +
      path("M-9 -2L-3 0L2 8L-10 8Z", kit) +
      path("M-2 2L5 4L19 0L5 9Z", mint) +
      line("M9 -3l-3 3M13 0l-3 3", ink, 1.9) +
      path("M-10 7Q13 10 28 6L28 10Q26 15 -9 13Q-11 11 -10 7Z", mint, ink, 2.5),
    trainerFront: edge("M-9 -4Q0 -9 9 -4L13 5Q16 14 0 13Q-16 14 -13 5Z", trim) +
      path("M-6 -4H6L8 4H-8Z", kit) + line("M-4 -1H4M-4 2H4", white, 1.7) +
      path("M-13 7Q0 10 13 7V11Q9 14 0 13Q-9 14 -13 11Z", mint, ink, 2.4),
    forearmOutline: edge(forearm, skin),
    forearm: path(forearm, skin) + path("M-6.2 24Q0 26 6.2 24L6 29Q0 31 -6 29Z", mint, ink, 1.7),
    upper: edge("M-9 0Q-10 20 -7.2 36C-7 46 7 46 7.2 36Q10 16 9 0Z", skin) +
      edge("M-12 1C-12 -15 12 -15 12 1L11 20Q0 24 -11 20Z", kit) +
      line("M-10 10Q0 13 10 10M-10 15Q0 18 10 15", trim, 2.7),
    fist: edge("M-8 -2Q-8 -8 -1 -8L5 -7Q10 -6 8 1L7 5Q4 10 -4 8Q-10 7 -8 -2Z", skin) +
      line("M-6 -2Q-2 -4 2 -1", ink, 1.8),
    palm: edge("M-7 -4Q-2 -10 5 -4L15 -1Q21 1 17 6L-6 6Q-9 3 -7 -4Z", skin) + line("M6 2l8 1", ink, 1.6),
    reach: edge("M-6 -1Q-6 -6 4 -6Q8 -6 8 1Q8 15 3 15Q-4 17 -6 -1Z", skin) + line("M3 4l1 6", ink, 1.7),
  };
}

function equipment(c) {
  const { ink, white, mint, metal, shorts } = c;
  const edge = (d, fill) => path(d, fill, ink, 3);
  const tube = (d, colour, size) => line(d, ink, size + 5) + line(d, colour, size);
  const plate = edge("M-19 -7L-16 -10H-10L-8 -7V7L-10 10H-16L-19 7Z", shorts) + line("M-15 -6V1", mint, 3);
  const weight = tube("M-14 0H14", metal, 5) + plate + group('transform="scale(-1 1)"', plate);
  const bell = tube("M-11 17Q-19 -1 -6 0H6Q19 -1 11 17", metal, 6) +
    edge("M-16 25Q-14 10 0 11Q15 10 16 25Q18 34 9 39H-9Q-18 35 -16 25Z", shorts) +
    line("M-10 25Q-10 20 -4 18", mint, 3.5) + line("M-5 34H5", metal, 2);
  const handle = edge("M-16 17L-9 1H9L16 17H8L4 6H-4L-8 17Z", metal) +
    tube("M-17 17H-8M8 17H17", ink, 1) + tube("M-12 0H12", mint, 6);
  const fan = circle(0, 0, 34, white, ink, 4) + circle(0, 0, 27, shorts, ink, 3) +
    Array.from({ length: 7 }, (_, i) => group(`transform="rotate(${round(i * 360 / 7)})"`, line("M0 -8Q8 -13 6 -20", metal, 3.5))).join("") +
    circle(0, 0, 7, mint, ink, 3);
  const bike = tube("M-56 -4H103", shorts, 6) +
    tube("M-20 -4L0 -54L-29 -135M0 -54L63 -120L75 -53L85 -4", metal, 7) +
    tube("M-7 -72L-27 -132", mint, 8) +
    box(-52, -138, 46, 10, 4, shorts, ink) +
    tube("M74 -57L64 -155L48 -177", metal, 6) + tube("M43 -177H65", mint, 8) +
    edge("M-18 -54Q-18 -71 0 -72L54 -62V-26L0 -35Q-18 -37 -18 -54Z", shorts) +
    circle(0, -54, 14, metal, ink, 3);
  const rower = tube("M-83 -17V-5M-96 -4H-72M114 -13L112 -5M101 -4H142", shorts, 5) +
    box(-94, -22, 211, 9, 4, metal, ink) +
    tube("M54 -21L69 -57", metal, 7) +
    tube("M135 -74L133 -119L124 -122", metal, 5) +
    box(106, -133, 31, 23, 4, shorts, ink) + line("M112 -117l4 -6l4 1l5 -5", mint, 2.3) +
    group('transform="translate(123 -52)"', fan) +
    box(107, -92, 24, 9, 4, metal, ink);
  const seat = circle(-9, 23, 4, metal, ink, 2.6) + circle(9, 23, 4, metal, ink, 2.6) +
    box(-21, 13, 42, 9, 4, shorts, ink) + line("M-15 16H15", mint, 2.5);
  const bench = ([x, right, y, type]) => {
    const w = right - x;
    if (type === "step") {
      return box(x, y, w, -y - 1, 5, metal, ink) + box(x - 2, y, w + 4, 9, 3, mint, ink) +
        line(`M${x + 12} -10l7 -9m5 9l7 -9m5 9l7 -9`, white, 3);
    }
    const legs = `M${x + 10} ${y + 7}L${x + 6} -5M${right - 10} ${y + 7}L${right - 6} -5`;
    const back = type === "chair" ? tube(`M${x + 4} ${y + 6}L${x - 3} ${y - 63}`, mint, 10) : "";
    return back + tube(legs, metal, 6) + box(x, y, w, 14, 5, shorts, ink) +
      line(`M${x + 6} ${y + 5}h${w - 12}`, mint, 3);
  };
  return { weight, bell, handle, fan, bike, rower, seat, bench, tube };
}

function focusArt(c, [type, a, b]) {
  const { ink, gold } = c;
  if (type === "level") {
    const d = `M-${b} 0h${b - 31}M31 0h${b - 31}`;
    return [at(a), line(d, ink, 7.5) + line(d, gold, 4.8)];
  }
  if (type === "grips") {
    return ["", [a, b].map((p) => group(`transform="${at(p)}"`,
      circle(0, 0, 14, "none", ink, 6) + circle(0, 0, 14, "none", gold, 3.8))).join("")];
  }
  if (type === "ring") {
    const rim = circle(0, 0, b, "none", ink, 7) + circle(0, 0, b, "none", gold, 4.8);
    return [at(a), rim];
  }
  if (type === "sole") {
    const d = "M-11 18H55Q68 18 72 8";
    const badge = circle(89, -4, 23, gold, ink, 3) +
      group(`color="${ink}" transform="translate(89 -4) rotate(18) translate(-12 -18)"`, FOOTPRINT);
    return [at(a), line(d, ink, 11) + line(d, gold, 8) + badge];
  }
  if (type === "orbit") {
    const arc = "M-66 0C-58 -45 58 -45 66 0M56 -4L66 0L69 -10";
    return [at(a, 0, b, 1), line(arc, ink, 7) + line(arc, gold, 4)];
  }
  const d = `M${point(a)}L${point(b)}`;
  return ["", line(d, ink, 7.5) + line(d, gold, 4.8)];
}

// Build the reusable, local-coordinate shapes once. Most of the work in
// each new frame is just placing those shapes with a different transform.
export function artwork(athlete, mono = false) {
  const base = mono ? blackAndWhite : colour;
  const c = mono ? blackAndWhite : athleteColours(athlete);
  const { ink, metal, mint, shorts, white } = base;
  const near = uniform(c, false), far = uniform(c, true);
  const gear = equipment(base);
  const { tube } = gear;
  const profile = portrait(c, false, false);
  const face = portrait(c, true, false);
  const eyesShut = portrait(c, true, true);
  const sideTop = jersey(c, false), frontTop = jersey(c, true);
  const waist = path("M-22 -12Q0 -15 22 -12L24 5Q24 17 6 16L0 13Q-22 21 -24 4Z", c.shorts, ink, 3);

  function frame(p) {
    const layers = [];
    const put = (name, transform, svg) => layers.push({ name, transform, svg });
    const clothes = (i) => i || p.front ? near : far;
    const drawLeg = (i) => {
      const { root, knee, ankle, front, angle } = p.legs[i];
      const art = clothes(i);
      const thigh = bone(root, knee, 54);
      put("thigh", thigh, art.thighOutline);
      put("shin", bone(knee, ankle, 53), art.shin);
      put("shorts", thigh, art.thigh);
      put("trainer", at(ankle, angle), front ? art.trainerFront : art.trainer);
    };
    const drawArm = (i) => {
      const { root, elbow, hand } = p.arms[i];
      const art = clothes(i);
      const forearm = bone(elbow, hand, 36);
      put("forearm", forearm, art.forearmOutline);
      put("sleeve", bone(root, elbow, 36), art.upper);
      put("wrist", forearm, art.forearm);
    };
    const drawHand = (i) => {
      const { grip, hand, elbow } = p.arms[i];
      put("hand", at(hand, grip === "reach" ? angle(elbow, hand) : 0), clothes(i)[grip]);
    };
    const drawHead = () => put("head", at(p.head, p.gaze), p.front ? (p.eyesClosed ? eyesShut : face) : profile);
    const drawPedal = (i) => {
      const pedal = p.pedals[i];
      put("crank", "", tube(`M0 -54L${point(pedal)}`, metal, 4));
      put("pedal", at(pedal), box(-15, -1, 30, 6, 2, shorts, ink));
    };
    const drawBand = () => {
      const [a, b] = p.arms.map((arm) => arm.hand);
      let band;
      if (p.band === "feet") {
        const [x, y] = p.legs[0].ankle;
        band = `M${point(a)}L${point([x + 16, y - 12])}q9 9 -6 11L${point(b)}`;
      } else if (p.band === "back") {
        const [x, y] = p.shoulder;
        band = `M${point(a)}L${point([x - 18, y + 12])}q-16 6 0 12L${point(b)}`;
      } else {
        band = `M${point(a)}m-6 15l6 -15L${point(b)}l6 15`;
      }
      put("band", "", tube(band, mint, p.light ? 2.5 : 4.5));
    };

    if (p.wall) put("wall", "", line("M-65 -185V-2H-84M-79 -145l14 -12M-79 -110l14 -12M-79 -75l14 -12M-79 -40l14 -12", metal, 5));
    if (p.rail) put("rail", "", tube("M62 -3V-161H-53", metal, 6));
    if (p.bench) put(p.bench[3] || "bench", "", gear.bench(p.bench));
    if (p.handles) for (const { hand } of p.arms) put("handle", at(hand), gear.handle);
    if (p.row) {
      put("rower", "", gear.rower);
      put("seat", at(p.hip), gear.seat);
    }
    if (p.pedals) drawPedal(0);
    if (p.ropes) {
      put("anchor", "", box(143, -17, 25, 16, 4, shorts, ink));
      p.ropes.forEach((points, i) => put("rope", "", tube(`M${points.map(point).join("L")}`, i ? mint : metal, 5)));
    }
    drawLeg(0);
    if (p.pedals) {
      put("bike", "", gear.bike);
      put("wheel", at([58, -42], angle([0, -54], p.pedals[0])), gear.fan);
      drawPedal(1);
    }
    if (!p.front) {
      drawArm(0);
      if (p.bench || p.rail) drawHand(0);
    }
    if (p.betweenLegs) put("kettlebell", at(...p.bell), gear.bell);
    put("waist", at(p.hip, p.lean, p.front ? 1.1 : 0.9, 1), waist);
    drawLeg(1);
    if (p.row) {
      put("strap", "", tube("M45 -46L66 -37", mint, 5));
      put("chain", "", line(`M${point(p.arms[1].hand)}H114`, ink, 3.8));
      put("oar", at(p.arms[1].hand), tube("M-11 5L19 -5", mint, 6));
    }
    put("jersey", at(p.hip, p.lean, 1, p.height / 64), p.front ? frontTop : sideTop);
    const headOnTop = p.behind || (!p.front && Math.abs(p.gaze) > 77);
    if (!headOnTop) drawHead();
    if (p.focus?.[0] === "level") put("focus", ...focusArt(c, p.focus));
    if (p.front) drawArm(0);
    drawArm(1);
    if (p.weights) for (const weight of p.weights) put("dumbbell", at(...weight), gear.weight);
    if (p.bell && !p.betweenLegs) put("kettlebell", at(...p.bell), gear.bell);
    if (p.band) drawBand();
    if (p.front || (!p.bench && !p.rail)) drawHand(0);
    drawHand(1);
    if (headOnTop) drawHead();
    if (p.focus && p.focus[0] !== "level") put("focus", ...focusArt(c, p.focus));
    return layers;
  }

  const ground = ([left, , width]) => {
    const x = left + width / 2;
    return `<ellipse cx="${x}" cy="1" rx="${round(width * 0.41)}" ry="6" fill="${ink}" opacity=".13"/>` +
      line(`M${round(left + 10)} 1h${width - 20}`, mono ? "#aaa" : metal, 2.4);
  };
  const arrow = line("M-11 0H11M2 -9L11 0L2 9", ink, 5);
  const unavailable = box(-34, -40, 68, 80, 9, white, ink, 5) +
    line("M-12 -10C-12 -31 18 -27 12 -9Q11 -4 1 1L1 8", ink, 6) + circle(1, 22, 3.8, ink);
  return { frame, ground, arrow, unavailable };
}
