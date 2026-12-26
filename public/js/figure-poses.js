// A pose is in floor coordinates (y = 0), facing right or facing the reader.
// Keep contact points in this space, not attached to a travelling torso. Joint
// 0 is the far limb in profile and the athlete's right in a front view.
const turn = Math.PI * 2;
const sin = (a) => Math.sin(a * turn / 360);
const cos = (a) => Math.cos(a * turn / 360);
const add = ([x, y], dx, dy) => [x + dx, y + dy];
const mix = (a, b, t) => a + (b - a) * t;
const between = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
const offset = (p, angle, x, y) => add(p, x * cos(angle) - y * sin(angle), x * sin(angle) + y * cos(angle));
const pair = (fn) => { fn(0, -1); fn(1, 1); };

// Intersection of the two bones' reach circles. Reverse the bend for an
// elbow vs. a knee. Explicit joints are used for foreshortened front views.
function bend(a, b, direction, upper, lower = upper) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const dist = Math.hypot(dx, dy);
  const along = (dist * dist + upper * upper - lower * lower) / (2 * dist);
  const across = direction * Math.sqrt(Math.max(0, upper * upper - along * along));
  return add(a, (dx * along + dy * across) / dist, (dy * along - dx * across) / dist);
}

function body(hip, lean = 0, front = false, height = 64) {
  const shoulder = offset(hip, lean, 0, -height);
  const p = {
    hip, shoulder, lean, front, height,
    head: offset(shoulder, lean, front ? 0 : 3, -36),
    gaze: front ? lean : lean * 0.56,
    arms: [], legs: [],
  };
  pair((i, s) => {
    p.arms.push({ root: front ? offset(shoulder, lean, s * 23, 0) : add(shoulder, -s * 6, 0) });
    p.legs.push({ root: front ? offset(hip, lean, s * 13, 0) : add(hip, -s * 5, 0) });
  });
  return p;
}

function leg(p, i, ankle, angle = 0, knee = bend(p.legs[i].root, ankle, 1, 54, 53), front = p.front) {
  Object.assign(p.legs[i], { ankle, angle, knee, front });
}

function arm(p, i, hand, elbow = bend(p.arms[i].root, hand, -1, 36), grip = "fist") {
  Object.assign(p.arms[i], { hand, elbow, grip });
}

function standing() {
  const p = body([0, -120], 0, true);
  pair((i, s) => leg(p, i, [s * 24, -15], 0, [s * 20, -67]));
  return p;
}

export function clubPose() {
  const p = standing();
  arm(p, 0, [-24, -129], [-48, -155]);
  arm(p, 1, [56, -204], [53, -168]);
  return p;
}

// Timelines use seconds, including the pauses in the coaching notes. The
// very same samples give us motion, the reduced-motion strip and print.
function phase(t, start, end) {
  const u = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return u * u * (3 - 2 * u);
}

const pulse = (t, out, hold, back) => phase(t, 0, out) - phase(t, out + hold, out + hold + back);

function clip([center, width, height], duration, stills, sample) {
  return { box: [center - width / 2, 16 - height, width, height], duration, stills, frame: (t) => sample(t % duration) };
}

function rep(box, pose, out = 1.25, hold = 0.35, back = 1.25, rest = 0.35) {
  return clip(box, out + hold + back + rest, [0, out], (t) => pose(pulse(t, out, hold, back)));
}

function alternate(box, pose, duration, peak) {
  return clip(box, duration * 2, [0, peak], (t) => pose(t % duration, t < duration ? 1 : 0));
}

function squat(depth, load, chair) {
  const p = body([-35 * depth, -120 + 54 * depth], depth * (load ? 24 : 32));
  if (chair) p.bench = [-110, -29, -49, "chair"];
  pair((i, s) => {
    leg(p, i, [-s * 13, -15]);
    if (load) {
      arm(p, i, add(p.shoulder, 28 - s * 6, 9));
    } else {
      const root = p.arms[i].root;
      const hand = offset(root, -62 - 29 * depth, 0, 71);
      arm(p, i, hand, undefined, "reach");
    }
  });
  if (load === "kb") {
    p.bell = [add(p.shoulder, 29, 2), 0];
    p.focus = ["ring", add(p.shoulder, 29, 21), 26];
  } else if (load === "db") {
    p.weights = [[add(p.shoulder, 28, 19), 90, 1]];
    p.focus = ["ring", add(p.shoulder, 28, 19), 24];
  } else {
    p.focus = ["sole", p.legs[1].ankle];
  }
  return p;
}

function squatClip({ key, easy, hard }) {
  const load = key === "kb-goblet-squat" ? "kb" : key === "goblet-squat" && !easy ? "db" : null;
  const chair = easy && key !== "goblet-squat";
  const box = chair ? [-6, 236, 289] : load ? [-13, 188, 289] : [15, 210, 289];
  const slow = hard && key === "squat";
  return rep(box, (t) => squat(t, load, chair), slow ? 3 : 1.4, hard ? (slow ? 1 : 2) : 0.36, 1.15);
}

// The line from the support (knee or ankle) to the shoulder is a rigid
// lever. Lowering the chest rotates the *entire* line about that support.
function pressUp(depth, knees, bench, handles = true) {
  const support = knees ? [-40, -11] : [-106, -31];
  const handY = bench ? -68 : handles ? -19 : -7;
  const length = knees ? 118 : 171;
  const angle = (drop) => Math.acos((support[1] - handY + 71 - drop * 46) / length) * 360 / turn;
  const lean = angle(depth);
  const p = body(offset(support, lean, 0, 64 - length), lean);
  const handX = offset(support, angle(0), 0, -length)[0];
  p.gaze = lean;
  if (bench) p.bench = [handX - 31, handX + 80, -61];
  else p.handles = handles;
  pair((i, s) => {
    const joint = offset(support, lean, 0, knees ? 0 : -53);
    leg(p, i, knees ? [-92 - s * 6, -24] : add(support, -s * 7, 0), knees ? 121 : 69, add(joint, -s * 5, 0));
    arm(p, i, [handX - s * 11, handY], undefined, p.handles ? "fist" : "palm");
  });
  p.focus = ["ring", p.arms[1].elbow, 15];
  return p;
}

function pushUp({ easy, hard }) {
  return rep(easy ? [-7, 280, 229] : [0, 294, 179], (t) => pressUp(t, !easy && !hard, easy), 1.5, 0.3, 1);
}

function plankLine(p, knees) {
  const end = knees ? p.legs[1].knee : p.legs[1].ankle;
  return ["line", add(end, -3, -23), offset(p.shoulder, p.lean, -29, 0)];
}

function forearmPlank({ easy }) {
  return rep([0, 298, 127], (t) => {
    const shoulder = [easy ? 55 : 64, -46];
    const support = easy ? [-58, -11] : [-106, -31];
    const lean = mix(65, easy ? 72.8 : 85, t);
    const p = body(offset(shoulder, lean, 0, 64), lean);
    p.gaze = lean;
    pair((i, s) => {
      const knee = easy ? support : between([-43, -11], [-53, -36], t);
      leg(p, i, easy ? [-110 - s * 5, -23] : add(support, -s * 6 + 13 * (1 - t), 0), easy ? 121 : 69, add(knee, -s * 5, 0));
      const elbow = [p.arms[i].root[0], -9];
      arm(p, i, add(elbow, 35, 2), elbow, "palm");
    });
    p.focus = plankLine(p, easy);
    return p;
  }, 1.15, 3, 1);
}

function highPlank({ easy, hard, key }) {
  const taps = key === "plank";
  const lower = hard && !taps;
  const release = taps ? 5.8 : 4.4;
  return clip([0, 294, 183], release + (lower ? 4.6 : 1.9), [0, taps ? 2.35 : 2], (t) => {
    const depth = lower ? pulse(t - release, 3, 0.1, 1.05) : 0;
    const p = pressUp(depth, easy, false, !taps);
    const exit = release + (lower ? 3.1 : 0);
    const back = phase(t, exit, exit + 1.25);
    pair((i) => {
      const { knee, ankle, angle, root } = p.legs[i];
      const step = (easy ? phase(t, 0, 1.2) : phase(t, i * 0.53, i * 0.53 + 0.78)) * (1 - back);
      const set = [root[0], -11];
      leg(p, i, between(add(set, -52, -13), ankle, step), mix(121, angle, step), between(set, knee, step));
      if (taps) {
        const lift = pulse(t - (i ? 1.5 : 3.65), 0.8, 0.36, 0.8);
        const hand = between(p.arms[i].hand, add(p.arms[1 - i].root, 1, 7), lift);
        hand[0] += 21 * sin(180 * lift);
        arm(p, i, hand, add(p.arms[i].root, -21 * lift, 35 - 10 * lift), lift > 0.1 ? "fist" : "palm");
      }
    });
    p.focus = taps ? ["ring", p.hip, 25] : plankLine(p, easy);
    return p;
  });
}

function sidePlank({ easy, hard }) {
  return rep([0, 279, 191], (lift) => {
    const lean = mix(51, hard ? 73 : 65, lift);
    const shoulder = [hard ? 55 : 37, -44 - 23 * sin(lean)];
    const p = body(offset(shoulder, lean, 0, 64), lean, true);
    const elbow = [p.arms[1].root[0], -9];
    arm(p, 1, add(elbow, 35, 2), elbow, "palm");
    const high = p.arms[0].root;
    const hand = offset(high, mix(-70, 0, lift), 0, -71);
    arm(p, 0, hand, between(high, hand, 0.5), "reach");
    pair((i) => {
      const floor = i ? -11 : -31;
      const knee = [-62, floor];
      if (hard || (easy && !i)) {
        const foot = [hard ? -99 : -108, easy ? -15 : floor - 4];
        leg(p, i, foot, 73, between(p.legs[i].root, foot, 0.5));
      } else {
        leg(p, i, [i ? -92 : -99, floor - 34], 126, knee, false);
      }
    });
    p.focus = ["ring", elbow, 14];
    return p;
  }, 1.1, 3, 1.1);
}

function bridge({ easy, hard }) {
  return rep([0, 282, 122], (lift) => {
    const lean = -90 - lift * (easy ? 12 : 24);
    const p = body(offset([-59, -22], lean, 0, 64), lean);
    p.gaze = -90;
    p.head = [-95, -27];
    pair((i, s) => {
      leg(p, i, [51 - s * 8, -15]);
      arm(p, i, [10 - s * 6, -7], [-24 - s * 6, -9], "palm");
    });
    p.focus = ["ring", p.hip, 24];
    return p;
  }, 1.35, hard ? 3 : 1, 1.45);
}

function deadBug({ easy, hard }) {
  const reach = hard ? 3 : 1.6;
  return alternate([6, 342, 146], (t, active) => {
    const p = body([23, -22], -90);
    p.gaze = -90;
    p.head = [-77, -27];
    const u = pulse(t, reach, 0.35, reach);
    pair((i) => {
      const armReach = !easy && i === active ? u : 0;
      const root = p.arms[i].root;
      root[1] -= 8 * armReach;
      const hand = offset(root, -58 * armReach, 0, -72);
      arm(p, i, hand, between(root, hand, 0.5), "reach");
      const extend = i !== active ? u : 0;
      const angle = (easy ? 60 : 79) * extend;
      const knee = offset(p.legs[i].root, angle, 0, -54);
      const ankle = offset(knee, easy ? 37 * extend : 6 * extend, 53, 0);
      leg(p, i, ankle, -74 + (easy ? 45 : 32) * extend, knee);
    });
    p.focus = ["line", [-32, 3], [23, 3]];
    return p;
  }, reach * 2 + 0.65, reach);
}

function birdDog({ easy, hard }) {
  const duration = hard ? 6.65 : 4.6;
  const stills = hard ? [1.2, 3] : [0, 1.2];
  return clip([-12, 355, 151], duration * (easy ? 4 : 2), stills, (elapsed) => {
    const t = elapsed % duration;
    const active = Math.floor(elapsed / duration) % 2 ? 0 : 1;
    const reach = pulse(t, 1.15, hard ? 4.05 : 2, 1.15);
    const tuck = hard ? pulse(t - 1.72, 1.25, 0.25, 1.25) : 0;
    const p = body([-32, -67], 90);
    p.head = [64, -51];
    p.gaze = 82;
    pair((i, s) => {
      const liftArm = i === active && (!easy || elapsed < 2 * duration);
      const liftLeg = i !== active && (!easy || elapsed >= 2 * duration);
      const a = liftArm ? reach : 0;
      const l = liftLeg ? reach : 0;
      const fold = liftArm ? tuck : 0;
      const bendKnee = liftLeg ? tuck : 0;
      const root = p.arms[i].root;
      root[1] -= 11 * a * (1 - fold);
      const end = offset(root, -90 * a, 0, 60 + 12 * a);
      const elbow = offset(root, mix(-90 * a, 40, fold), 0, 30 + 6 * a);
      const hand = between(end, [28, -15], fold);
      arm(p, i, hand, elbow, a ? "reach" : "palm");
      const knee = offset(p.legs[i].root, mix(90 * l, -45, bendKnee), 0, 56);
      const extend = l * (1 - sin(180 * bendKnee));
      const ankle = offset(knee, 14 * (1 - extend), -52, 0);
      leg(p, i, add(ankle, -s * 3, 0), 122 + 49 * extend, knee);
    });
    p.focus = ["line", [-56, -99], [43, -99]];
    return p;
  });
}

function balance({ easy, hard }) {
  return rep([0, 258, 290], (t) => {
    const p = body([10 * t, -120], 0, true);
    leg(p, 1, [20, -15], 0, [18 + 3 * t, -67]);
    const knee = between([-20, -67], easy ? [-37, -74] : [-40, -114], t);
    leg(p, 0, between([-20, -15], easy ? [-41, -30] : [-42, -62], t), easy ? 50 * t : 6 * t, knee, !easy);
    pair((i, s) => {
      const root = p.arms[i].root;
      const hand = offset(root, -s * (12 + 69 * t), 0, 71);
      arm(p, i, hand, between(root, hand, 0.5), "reach");
    });
    p.eyesClosed = hard && t > 0.92;
    p.focus = ["line", [5, 3], [35, 3]];
    return p;
  }, 1.45, 3.4, 1.4);
}

function stepUp({ easy, hard }) {
  return rep([0, 237, 328], (t) => {
    const p = body(between([-47, -120], [16, -158], t), 12 * (1 - t));
    p.bench = [-7, 87, -39, "step"];
    leg(p, 1, [21, -54]);
    leg(p, 0, [-53 + 95 * t ** 1.32, -15 - 39 * t - 34 * sin(180 * t)], 9 * sin(180 * t));
    if (easy) {
      p.rail = true;
      arm(p, 0, [37, -161]);
    } else {
      arm(p, 0, offset(p.arms[0].root, -37 + 54 * t, 0, 63));
    }
    arm(p, 1, offset(p.arms[1].root, 17 - 54 * t, 0, 63));
    p.focus = ["line", [9, -39], [50, -39]];
    return p;
  }, 1.5, 0.65, hard ? 3 : 1.65);
}

function bandRow({ easy, hard }) {
  return rep([0, 247, 174], (t) => {
    const p = body([-42, -19]);
    pair((i, s) => {
      leg(p, i, [62 - s * 6, -16], -69);
      arm(p, i, add(p.arms[i].root, mix(66, 14, t), 28));
    });
    p.band = "feet";
    p.light = easy;
    p.focus = ["line", [-75, -97], [-75, -22]];
    return p;
  }, 1.2, hard ? 2 : 0.45, 1.6);
}

function benchRow({ easy, hard }) {
  if (easy) return bandRow({});
  return rep([0, 279, 203], (t) => {
    const p = body([-38, -121], 84);
    p.gaze = 72;
    p.bench = [-111, 75, -60];
    leg(p, 0, [-85, -84], 120, [-34, -71]);
    leg(p, 1, [-56, -15]);
    arm(p, 0, [44, -67], undefined, "palm");
    const hand = between([20, -56], [-15, -113], t);
    arm(p, 1, hand);
    p.weights = [[hand, 0, 1]];
    p.focus = ["ring", p.arms[1].elbow, 16];
    return p;
  }, 1.3, hard ? 2 : 0.5, 1.5);
}

function apart(t, easy) {
  const p = standing();
  pair((i, s) => {
    const root = p.arms[i].root;
    const hand = add(root, s * mix(easy ? 22 : 5, 71, t), 7 - t * 4);
    arm(p, i, hand, add(between(root, hand, 0.5), 0, 4));
  });
  p.band = "across";
  p.focus = ["grips", p.arms[0].hand, p.arms[1].hand];
  return p;
}

function doubleOrSingle(box, hard, pose) {
  return hard
    ? alternate(box, (t, active) => pose(pulse(t, 1.25, 0.4, 1.4), active), 3.4, 1.25)
    : rep(box, (t) => pose(t, null), 1.25, 0.4, 1.4);
}

function chestPress({ easy, hard }) {
  return doubleOrSingle([22, 204, 288], hard, (t, active) => {
    const p = body([0, -117]);
    pair((i, s) => {
      leg(p, i, [-s * 26, -15]);
      arm(p, i, add(p.arms[i].root, 19 + (active === null || i === active ? 52 * t : 0), 11));
    });
    p.band = "back";
    p.light = easy;
    p.focus = ["line", [25, -143], [83, -143]];
    return p;
  });
}

function lateralRaise({ easy, hard }) {
  return rep([0, 269, 289], (t) => {
    const p = standing();
    p.weights = [];
    pair((i, s) => {
      const theta = -s * (13 + 77 * t);
      const root = p.arms[i].root;
      const elbow = offset(root, theta + 7 * s, 0, 36);
      const hand = offset(elbow, theta - 7 * s, 0, 36);
      arm(p, i, hand, elbow);
      if (!easy) p.weights.push([hand, theta + s * 90, 0.82]);
    });
    p.focus = ["level", p.shoulder, 119];
    return p;
  }, 1.4, 0.3, hard ? 3 : 1.5);
}

function overhead({ easy, hard }) {
  return doubleOrSingle([0, 240, easy ? 269 : 308], hard, (t, active) => {
    const p = easy ? body([0, -84], 0, true) : standing();
    if (easy) p.bench = [-63, 63, -65];
    p.weights = [];
    pair((i, s) => {
      if (easy) leg(p, i, [s * 26, -15], 0, [s * 27, -68]);
      const u = active === null || active === i ? t : 0;
      const hand = [s * (54 - 22 * u * u), p.shoulder[1] - 2 - 69 * u];
      const elbow = bend(p.arms[i].root, hand, -s, 36);
      arm(p, i, hand, elbow);
      p.weights.push([hand, 0, 0.82]);
    });
    p.focus = ["line", [85, p.shoulder[1]], [85, p.shoulder[1] - 70]];
    return p;
  });
}

function carry({ key, easy, hard }) {
  const single = key === "suitcase-carry";
  const stops = single && hard;
  const stride = stops ? 2.8 : 1.95;
  const setDown = 1.65 + stride * 3 + (stops ? 6 : 0);
  return clip([0, 228, 290], setDown + 1.85, [1.55 + stride * 0.25, 1.55 + stride * 0.75], (t) => {
    const up = pulse(t, 1.4, setDown - 1.4, 1.4);
    const gait = Math.max(0, Math.min(t - 1.55, setDown - 1.65));
    const cycle = stops ? Math.min(stride, gait % (stride + 3)) : gait;
    const angle = 360 * cycle / stride;
    const strideX = sin(angle);
    const bell = single && !easy;
    // Front-view foreshortening: squat to collect both weights; hinge for one.
    const p = body([3 * strideX, mix(bell ? -83 : -49, -120, up) + 3 * strideX ** 2], 0, true, mix(bell ? 28 : 33, 64, up));
    p.weights = [];
    pair((i, s) => {
      const forward = strideX * s;
      const air = Math.max(0, forward);
      const x = mix(34, !single && hard ? 7 : 16, up);
      const ankle = [s * x + 8 * forward, -15 - 26 * air];
      const knee = [s * (mix(38, 15, up) + 9 * sin(180 * up)) + forward * 17, -65 - 27 * air];
      leg(p, i, ankle, -s * 11 * air, knee);
      const hand = [s * mix(57, 44, up) - 6 * forward, p.shoulder[1] + 69 - 2 * air];
      if (single && !i) hand[1] -= 12 * (1 - up);
      arm(p, i, hand, [s * mix(46, 35, up) - 4 * forward, p.shoulder[1] + 34]);
      if (single && !i) return;
      if (bell) p.bell = [hand, 0];
      else p.weights.push([hand, 0, !single && easy ? 0.78 : 1]);
    });
    const heel = p.legs[strideX > 0 ? 0 : 1].ankle;
    p.focus = single
      ? ["level", p.shoulder, 68]
      : ["line", add(heel, -13, 18), add(heel, 13, 18)];
    return p;
  });
}

function hinge(depth) {
  const p = body([-43 * depth, -120 + 26 * depth], 73 * depth);
  p.gaze = 61 * depth;
  pair((i, s) => leg(p, i, [-s * 12, -15]));
  p.focus = ["ring", p.hip, 25];
  return p;
}

function deadlift({ easy, hard }) {
  return rep([0, 224, 290], (t) => {
    const p = hinge(easy ? t : 1 - t);
    if (easy) {
      p.wall = true;
      pair((i) => arm(p, i, add(p.legs[i].root, 2, -8)));
    } else {
      const hand = [mix(9, 5, t), p.shoulder[1] + 72];
      pair((i, s) => arm(p, i, add(hand, -s * 6, 0)));
      p.bell = [hand, 0];
    }
    return p;
  }, 1.4, 0.5, hard ? 3 : 1.6);
}

function swing({ easy, hard }) {
  if (easy) return deadlift({});
  const arc = 2.2;
  const last = arc * (hard ? 3 : 1);
  return clip([16, 262, 290], last + 2.35, [0.85, 1.92], (t) => {
    const moving = Math.max(0, Math.min(last, t - 0.85));
    const swing = (1 - cos(360 * moving / arc)) / 2;
    const hike = pulse(t, 0.85, last, 0.95);
    // The hips extend before the bell reaches the top of its arc.
    const p = hinge(1 - phase(swing, 0, 0.68));
    const angle = mix(22, -57 + 139 * swing, hike);
    const hand = between([44, -41], offset(p.shoulder, -angle, 0, 72), hike);
    pair((i, s) => arm(p, i, add(hand, -s * 6, 0)));
    p.bell = [hand, -angle * hike];
    p.betweenLegs = angle < -15;
    return p;
  });
}

function halo({ easy, hard }) {
  const duration = 4.7;
  return alternate([0, 240, hard ? 250 : 306], (t, active) => {
    const p = hard ? body([0, -65], 0, true) : standing();
    if (hard) pair((i, s) => leg(p, i, [s * 32, -18], 0, [s * 19, -11]));
    const theta = (active ? 1 : -1) * 360 * phase(t, 0, duration - 0.3);
    const center = add(p.shoulder, 53 * sin(theta), 34 * cos(theta) - 14);
    const grip = add(center, 0, easy ? 0 : 12);
    pair((i, s) => {
      const hand = add(grip, s * 10, 0);
      arm(p, i, hand, bend(p.arms[i].root, hand, s, 36));
    });
    if (easy) p.weights = [[center, 0, 0.84]];
    else p.bell = [add(center, 0, 25), 180];
    p.behind = cos(theta) < 0;
    p.focus = ["orbit", p.head, active ? 1 : -1];
    return p;
  }, duration, 1.16);
}

function waves({ easy, hard }) {
  const duration = easy ? 1.8 : 1.14;
  return clip([8, 360, 254], duration, [duration / 4, duration * 0.75], (t) => {
    const p = body([-109, -95], 20);
    const theta = 360 * t / duration;
    p.ropes = [];
    pair((i, s) => {
      const phase = theta + (hard && i ? 180 : 0);
      const hand = add(p.arms[i].root, 49, 16 - (easy ? 33 : 26) * sin(phase));
      leg(p, i, [-87 - s * 21, -15]);
      arm(p, i, hand);
      const rope = [hand];
      for (let j = 1; j <= 36; j++) {
        const u = j / 36;
        const y = (1 - u) * (p.shoulder[1] + 16 - (easy ? 33 : 26) * sin(phase - u * 725)) - 7 * u;
        rope.push([mix(hand[0], 155, u), y + i * 10 * sin(180 * u)]);
      }
      p.ropes.push(rope);
    });
    p.focus = ["ring", p.arms[1].hand, 16];
    return p;
  });
}

function bike({ id, easy }) {
  const duration = id === "bike-intervals" ? (easy ? 1.42 : 1.04) : (easy ? 2.15 : 1.72);
  return clip([10, 239, 313], duration, [0, duration / 2], (t) => {
    const p = body([-29, -150], 17);
    const crank = [0, -54];
    p.pedals = [];
    pair((i, s) => {
      const angle = 360 * t / duration + i * 180;
      const pedal = offset(crank, angle, 0, -20);
      p.pedals.push(pedal);
      leg(p, i, add(pedal, -9, -15));
      arm(p, i, [52 - s * 6, -177]);
    });
    p.focus = ["ring", crank, 29];
    return p;
  });
}

function rowPose(legs, lean, pull, focus = "hands") {
  const p = body([mix(-1, -55, legs), -48], lean);
  pair((i, s) => {
    leg(p, i, [49 - s * 4, -30], -63);
    arm(p, i, [p.arms[i].root[0] + mix(68, 16, pull), -88]);
  });
  p.row = true;
  const spot = focus === "legs" ? p.legs[1].knee : focus === "body" ? p.hip : p.arms[1].hand;
  p.focus = ["ring", spot, focus === "body" ? 22 : 15];
  return p;
}

function stroke(t, last = false) {
  // Disjoint drive intervals and the *reverse* order on recovery. The
  // handle clears the knees before the seat can travel forwards again.
  const legs = phase(t, 0, 0.2) - (last ? 0 : phase(t, 0.69, 0.99));
  const body = phase(t, 0.2, 0.3) - phase(t, 0.54, 0.69);
  const arms = phase(t, 0.3, 0.39) - phase(t, 0.42, 0.54);
  const focus = t < 0.2 || t > 0.69 ? "legs" : t < 0.3 || t > 0.54 ? "body" : "hands";
  return rowPose(legs, mix(14, -14, body) - (last ? 14 * phase(t, 0.54, 0.69) : 0), arms, focus);
}

function row({ id, easy, hard }) {
  const box = [18, 309, 214];
  if (id !== "row-technique") {
    const duration = id === "row-sprint" && !easy ? 2.45 : 3.4;
    return clip(box, duration, [0, duration * 0.4], (t) => stroke(t / duration));
  }
  const bodyPull = (t) => rowPose(1, -14 * pulse(t, 0.8, 1.15, 0.85), pulse(t - 0.8, 0.52, 0.1, 0.53));
  if (easy) return clip(box, 3, [0, 1.36], bodyPull);
  const pause = hard ? 1 : 0;
  const full = 3.7 + pause;
  // Five arm pulls, five body + arm pulls, roll up to the catch, five
  // complete strokes. End sitting tall, ready for the arms-only drill.
  return clip(box, 28.2 + 5 * full, [1, 11.8, 28.2], (t) => {
    if (t < 11) return rowPose(1, 0, pulse(t % 2.2, 0.96, 0.16, 0.96));
    if (t < 26) return bodyPull((t - 11) % 3);
    if (t < 28.2) return rowPose(1 - phase(t, 26.65, 28.2), 14 * phase(t, 26, 26.65), 0);
    const elapsed = t - 28.2;
    return stroke(Math.max(0, elapsed % full - pause) / 3.7, elapsed >= full * 4);
  });
}

function circuit({ easy, hard }) {
  const stations = [
    (t) => squat(t, null, false),
    (t) => pressUp(t, true, false),
    (t) => apart(t, false),
  ];
  const move = hard ? 1.5 : 1.05;
  const hold = hard ? 1 : 0.25;
  const beat = 2 * move + hold + 0.25;
  const station = beat * (easy ? 3 : 5) + 0.4;
  return clip([0, 312, 289], 3 * station, stations.map((_, i) => i * station + move), (t) => {
    const index = Math.floor(t / station);
    const elapsed = t % station;
    const p = stations[index](pulse(elapsed % beat, move, hold, move));
    if (elapsed > station - 0.4) {
      const next = stations[(index + 1) % stations.length](0);
      return { ...stations[index](0), dissolve: phase(elapsed, station - 0.4, station), next };
    }
    return p;
  });
}

// The drawing, not free-form exercise text, selects the artwork. Only a
// matching starter id selects its bespoke variations and cue overrides.
// Each entry is [starter id(s), clip builder, optional coaching cue index].
const drawings = {
  squat: ["bodyweight-squat", squatClip],
  "goblet-squat": ["db-goblet-squat", squatClip],
  "kb-goblet-squat": ["kb-goblet-squat", squatClip],
  "push-up-knees": ["handle-push-up", pushUp, 1],
  "plank-high": ["push-up-hold", highPlank],
  plank: ["plank", (opts) => opts.hard ? highPlank(opts) : forearmPlank(opts)],
  "glute-bridge": ["glute-bridge", bridge, 1],
  "dead-bug": ["dead-bug", deadBug],
  "side-plank": ["side-plank", sidePlank, 1],
  "bird-dog": ["bird-dog", birdDog],
  bike: [["bike-easy", "bike-intervals"], bike],
  row: [["row-technique", "row-intervals", "row-sprint"], row],
  "band-row": ["band-row", bandRow],
  "band-pull-apart": ["band-pull-apart", ({ easy, hard }) => rep([0, 249, 289], (t) => apart(t, easy), 1.3, hard ? 2 : 0.35)],
  "band-press": ["band-chest-press", chestPress],
  "lateral-raise": ["lateral-raise", lateralRaise, 1],
  "overhead-press": ["overhead-press", overhead, 1],
  "farmers-walk": ["farmers-walk", carry, 2],
  "suitcase-carry": ["suitcase-carry", carry],
  "kb-deadlift": ["kb-deadlift", deadlift],
  "kb-swing": ["kb-swing", swing],
  "kb-halo": ["kb-halo", halo],
  "bench-row": ["bench-row", benchRow, 1],
  "step-up": ["step-up", stepUp],
  balance: ["single-leg-balance", balance, 1],
  "battle-rope": ["battle-rope-waves", waves, 1],
  circuit: ["mini-circuit", circuit, 1],
};

export const ILLUSTRATION_KEYS = Object.keys(drawings).sort();

function starter(key, id) {
  return ILLUSTRATION_KEYS.includes(key) && [drawings[key][0]].flat().includes(id);
}

export function movement(key, id, version, side) {
  if (!ILLUSTRATION_KEYS.includes(key)) return null;
  const known = !id || starter(key, id);
  const options = { key, id, easy: known && version === "easier", hard: known && version === "harder" };
  const move = drawings[key][1](options);
  const front = ["side-plank", "suitcase-carry", "balance"].includes(key);
  const profile = ["bench-row", "step-up"].includes(key);
  move.mirror = front ? side === "right" : profile && side === "left";
  return move;
}

export function coachingCue(ex, version = "normal") {
  const { id, illustration: key, cues = [] } = ex;
  if (!starter(key, id)) return cues[0] || "";
  if (key === "squat") return cues[2] === "Whole foot stays on the floor" ? "Whole foot on the floor" : cues[2] || cues[0];
  if (version === "easier") {
    if (key === "bench-row") return "Sit tall like a rocket";
    if (key === "goblet-squat") return "Whole foot on the floor";
    if (key === "kb-swing") return "Hips back, not down";
    if (key === "plank") return "Straight line to your knees";
    if (id === "row-technique") return cues[1] || cues[0] || "";
  }
  if (key === "plank" && version === "harder") return "Keep your hips level";
  const cue = id === "row-sprint" ? 1 : drawings[key][2] || 0;
  return cues[cue] || cues[0] || "";
}
