// A substitution should not tell the athlete to pick up the original weights
// or perform the original move while showing a different one.
export function selectedExercise(ex, version) {
  if (version !== "easier") return ex;
  if (["handle-push-up", "row-technique", "db-goblet-squat", "bench-row", "kb-deadlift", "kb-halo", "kb-swing"].includes(ex.id)) {
    return { ...ex, name: ex.easier.name };
  }
  if (ex.id === "lateral-raise") return { ...ex, name: ex.name.replace(/ \(1kg\)$/, "") };
  return ex;
}

// Resolve once when the child chooses a version. The preview, clock and every
// subsequent set use the same target, including after a pause or a reload.
export function targetFor(item, ex, version) {
  const variation = version === "normal" ? null : ex[version];
  return {
    mode: item.mode,
    sets: item.sets,
    restSeconds: item.restSeconds,
    perSide: variation?.perSide ?? Boolean(ex.perSide),
    seconds: item.mode === "time" ? variation?.seconds ?? item.seconds : null,
    reps: variation?.reps ?? item.reps ?? null,
  };
}

export function targetText(target) {
  if (target.mode === "reps") {
    return target.perSide ? `${target.reps} left + ${target.reps} right` : `${target.reps} reps`;
  }
  const reps = target.reps ? ` · ${target.reps} of each` : "";
  return `${target.seconds} sec${target.perSide ? " each side" : ""}${reps}`;
}

export function stage(phase, seconds = null, side = null) {
  return { phase, side, remainingMs: seconds === null ? null : seconds * 1000, deadline: null, paused: false };
}

export function startSet(target, set = 1) {
  const firstSide = target.perSide && target.mode === "time" ? "left" : null;
  return { ...stage("do", target.seconds, firstSide), target, set };
}

/** Called at zero for timed work, or once after both sides of a rep set. */
export function nextStep({ phase, side, target, set }) {
  if (phase === "switch") return stage("do", target.seconds, "right");
  if (phase === "rest") return startSet(target, set + 1);
  if (phase !== "do") throw new Error(`Cannot finish a set during ${phase}`);
  if (side === "left") return stage("switch", 5);
  if (set === target.sets) return { ...stage("rate"), effort: null, reflection: null };
  return target.restSeconds ? stage("rest", target.restSeconds) : startSet(target, set + 1);
}

export function remaining(state, now) {
  return state.deadline === null ? state.remainingMs : Math.max(0, state.deadline - now);
}

export function clockReading(state, now, previousSecond) {
  const left = remaining(state, now);
  const second = Math.ceil(left / 1000);
  // Skip stale countdown notes after a stall, but still chime when crossing zero.
  const boundary = state.deadline - second * 1000;
  const cue = !state.paused && previousSecond > second &&
    (second === 0 || (second <= 3 && now - boundary < 500));
  return { left, second, cue };
}

// Deadlines are monotonic and only valid in the current document. Persist a
// stopped clock, not a wall time that can advance while nobody is exercising.
export function pause(state, now) {
  return { ...state, paused: true, remainingMs: remaining(state, now), deadline: null };
}

export function resume(state, now) {
  return { ...state, paused: false, deadline: state.remainingMs === null ? null : now + state.remainingMs };
}

export function exerciseResult(state, item, practised = false) {
  const completed = state.phase === "rate";
  const setsDone = completed || state.phase === "rest" ? state.set : state.set - 1;
  return {
    exerciseId: item.exerciseId,
    version: state.version,
    completed,
    setsDone,
    practised: practised || setsDone > 0 || state.phase === "switch" || state.side === "right",
    effort: completed ? state.effort : null,
    reflection: completed ? state.reflection : null,
  };
}

export const workoutKey = (kidId, planId) => `kids-gym.workout.${kidId}.${planId}`;

export function savedWorkout(kidId, planId) {
  const key = workoutKey(kidId, planId);
  return JSON.parse(localStorage.getItem(key) ?? sessionStorage.getItem(key) ?? "null");
}

// randomUUID isn't available on a tablet connected over plain LAN HTTP.
function attemptId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function openWorkout(plan, exercises, saved) {
  if (saved?.attemptId) return saved;
  const base = {
    planId: plan.id,
    attemptId: attemptId(),
    itemIdx: 0,
    set: 1,
    version: "normal",
    warmupDone: false,
    cooldownDone: false,
    stoppedEarly: false,
    results: [],
    moveIdx: 0,
  };
  if (!saved) {
    return { ...base, ...(plan.warmup.length ? stage("warmup", plan.warmup[0].seconds) : stage("learn")) };
  }

  // v0.1 tracked the set, but not the clock. Reopen timed stages paused and
  // never silently throw away a checked-in exercise or a pending save.
  const state = { ...base, ...saved };
  if (saved.phase === "done") return { ...state, ...stage("save") };
  if (saved.phase === "warmup" || saved.phase === "cooldown") {
    const moveIdx = saved.phase === "warmup" ? saved.warmIdx : saved.coolIdx;
    return { ...state, ...stage(saved.phase, plan[saved.phase][moveIdx].seconds), moveIdx, paused: true };
  }
  const item = plan.items[state.itemIdx];
  const target = targetFor(item, exercises[item.exerciseId], state.version);
  if (saved.phase === "rest") return { ...state, ...stage("rest", target.restSeconds), target, paused: true };
  if (saved.phase === "rate") {
    return { ...state, ...stage("rate"), target, effort: saved.pending?.effort ?? null, reflection: saved.pending?.goodForm ? "got-it" : null };
  }
  return { ...state, ...stage("learn"), target };
}

export function submission({ attemptId, planId, results, warmupDone, cooldownDone, stoppedEarly }) {
  return { attemptId, planId, results, warmupDone, cooldownDone, stoppedEarly };
}
