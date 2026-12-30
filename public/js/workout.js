import { brand, icon } from "./club.js";
import { demoView } from "./demo.js";
import { coachingCue } from "./figures.js";
import { renderFinish } from "./stamps.js";
import { api, beep, clock, enableAudio, h, mount, screenWakeLock, topbar } from "./util.js";
import {
  clockReading, exerciseResult, nextStep, openWorkout, pause, resume, savedWorkout,
  selectedExercise, stage, startSet, submission, targetFor, targetText, workoutKey,
} from "./workout-state.js";

const EFFORTS = [
  ["easy", "Easy", "😌"],
  ["just-right", "Just right", "😊"],
  ["hard", "Hard", "😅"],
];
const REFLECTIONS = [
  ["got-it", "Got it"],
  ["practising", "Still practising"],
  ["again", "Show me again"],
];
const VERSIONS = [["easier", "Easier"], ["normal", "Normal"], ["harder", "Harder"]];
const TIMER_PITCH = { 3: 523, 2: 659, 1: 784, 0: 1047 };

function supervision(ex, item, version) {
  const bench = ex.illustration === "push-up-knees" && version === "easier";
  const adult = ex.adultWatch || item.optional || bench;
  const setup = ex.id === "step-up" || ex.id === "single-leg-balance" ? ex.steps[0] : null;
  if (!adult && !ex.safety && !setup) return null;
  return h("div", { class: "alert" }, icon(adult ? "adult" : "safety"),
    h("p", {}, adult ? h("strong", {}, bench ? "Ask an adult to hold the bench. " : "Adult watching. ") : null,
      [ex.safety, setup].filter(Boolean).join(" ")));
}

function guide(ex, item, version, target) {
  if (ex.id === "mini-circuit" && target.mode === "time") {
    return target.reps ? `${target.reps} each: squats, push-ups, band pull-aparts.` : ex.steps.slice(0, 3).join(" · ");
  }
  if (ex.id === "row-technique" && version === "easier") return null;
  if (ex.id === "handle-push-up" && version !== "normal") return null;
  if (ex.id === "push-up-hold" && version === "harder") return "Lower slowly for 3 seconds at the end.";
  if (target.perSide && target.mode === "reps") {
    return ["dead-bug", "bird-dog"].includes(ex.illustration) ? "Alternate sides" : "Left first, then right";
  }
  if (item.optional || target.perSide || ex.perSide || ex.id === "bike-intervals") return null;
  return item.note;
}

export async function renderWorkout(kidId, planId) {
  const key = workoutKey(kidId, planId);
  const home = `#/kid/${kidId}`;
  const route = location.hash;
  const playback = { slow: false };
  let state = savedWorkout(kidId, planId);
  let interval;
  let demo;

  // A lost response may follow a successful commit. Retry the original payload
  // before looking up a plan which a parent might since have edited or removed.
  if (state?.phase === "save") return finish();
  const [{ plan, exercises }, { kid }] = await Promise.all([api(`/api/plans/${planId}`), api(`/api/kids/${kidId}/progress`)]);
  if (location.hash !== route) return;
  state = openWorkout(plan, exercises, state);
  if (state.phase === "save") {
    persist();
    return finish();
  }

  const keepAwake = screenWakeLock(window.isSecureContext ? navigator.wakeLock : null);
  const pausable = () => ["warmup", "do", "rest", "switch", "cooldown"].includes(state.phase);
  const item = () => plan.items[state.itemIdx];
  const exercise = () => selectedExercise(exercises[item().exerciseId], state.version);

  function release() {
    clearInterval(interval);
    demo?.destroy();
    demo = null;
  }

  function persist() {
    const snapshot = state.phase !== "save" && pausable() ? pause(state, performance.now()) : state;
    localStorage.setItem(key, JSON.stringify(snapshot));
    sessionStorage.removeItem(key);
  }

  function leave() {
    keepAwake(false);
    if (pausable()) persist();
    release();
    document.removeEventListener("click", enableAudio, true);
    document.removeEventListener("visibilitychange", hide);
    window.removeEventListener("pagehide", pauseActivity);
    window.removeEventListener("hashchange", leave);
  }

  function pauseActivity() {
    if (pausable() && !state.paused) go(pause(state, performance.now()));
  }

  function hide() {
    if (document.hidden) pauseActivity();
  }

  // A restored workout can start here without a visit to the mission intro.
  document.addEventListener("click", enableAudio, true);
  document.addEventListener("visibilitychange", hide);
  window.addEventListener("pagehide", pauseActivity);
  window.addEventListener("hashchange", leave);
  go(state);

  function go(update) {
    release();
    state = { ...state, ...update };
    if (pausable() && !state.paused) {
      state = (document.hidden ? pause : resume)(state, performance.now());
    }
    keepAwake(pausable() && !state.paused);
    persist();
    switch (state.phase) {
      case "warmup":
      case "cooldown":
      case "rest":
        return renderBreak();
      case "learn":
        return renderLearn();
      case "do":
      case "switch":
        return renderSet();
      case "rate":
        return renderRate();
      case "save":
        leave();
        return finish();
      default:
        throw new Error("This practice could not be resumed. Ask an adult to check it.");
    }
  }

  function header(label) {
    return topbar(
      h("div", { class: "run-title" }, h("img", { src: "/icon.svg", alt: "" }), label),
      h("span", { class: "spacer" }),
      h("button", { class: "stop-btn", onclick: stop }, icon("stop"), "Stop"),
    );
  }

  function stop() {
    pauseActivity();
    const results = [...state.results];
    if (!["warmup", "cooldown"].includes(state.phase)) results.push(exerciseResult(state, item()));
    const last = results.at(-1);
    const hasWork = results.some((r) => r.practised || r.completed);
    const inSet = state.phase === "do" && !last.practised;
    const save = () => {
      dialog.close();
      go({ ...stage("save"), stoppedEarly: true, results });
    };
    const discardEmpty = () => {
      dialog.close();
      leave();
      localStorage.removeItem(key);
      location.hash = home;
    };
    const dialog = h("dialog", { class: "stop-dialog", "aria-labelledby": "stop-title", onclose: () => dialog.remove() },
      h("h2", { id: "stop-title" }, "Stop here?"),
      h("p", {}, "Put your equipment down safely. If anything hurts, tell an adult."),
      inSet ? h("p", {}, `Did you practise some of ${exercise().name}?`) : null,
      inSet ? h("button", { class: "primary", onclick: () => { last.practised = true; save(); } }, "Yes, save my practice") : null,
      h("button", { class: inSet ? "secondary" : "primary", onclick: hasWork ? save : discardEmpty },
        hasWork ? (inSet ? "Save earlier moves only" : "Save partial practice") : "Stop without saving"),
      h("button", { class: "secondary", onclick: () => dialog.close() }, "Back to training"),
    );
    document.getElementById("app").append(dialog);
    dialog.showModal();
  }

  function advance() {
    const results = [...state.results, exerciseResult(state, item())];
    const itemIdx = state.itemIdx + 1;
    if (itemIdx < plan.items.length) {
      go({ ...stage("learn"), results, itemIdx, set: 1, version: "normal", effort: null, reflection: null });
    } else {
      go({ ...(plan.cooldown.length ? stage("cooldown", plan.cooldown[0].seconds) : stage("save")), results, moveIdx: 0 });
    }
  }

  function clockView(seconds, onDone) {
    const timer = state;
    const number = h("div", { class: "digits", role: "timer", "aria-live": "off" });
    const fill = h("span");
    let lastSecond;
    function tick(initial = false) {
      if (!initial && (timer !== state || document.hidden || location.hash !== route)) return;
      const { left, second, cue } = clockReading(timer, performance.now(), lastSecond);
      fill.style.transform = `scaleX(${left / (seconds * 1000)})`;
      if (second && second === lastSecond) return;
      number.textContent = clock(second);
      lastSecond = second;
      if (state.paused || initial) return;
      if (cue) beep(TIMER_PITCH[second], second === 0 ? 450 : 120);
      if (second === 0) onDone();
      else persist();
    }
    tick(true);
    if (!state.paused) interval = setInterval(tick, 100);
    return h("div", { class: "clock" }, number, h("div", { class: "clock-track", "aria-hidden": "true" }, fill));
  }

  function pauseButton() {
    return h("button", {
      class: state.paused ? "primary" : "outline",
      onclick: () => state.paused ? go({ paused: false }) : pauseActivity(),
    }, icon(state.paused ? "play" : "pause"), state.paused ? "Resume" : "Pause");
  }

  function renderBreak() {
    const { phase, moveIdx } = state;
    const warm = phase === "warmup";
    const rest = phase === "rest";
    const moves = plan[phase];
    const move = rest ? null : moves[moveIdx];
    const next = rest ? `${exercise().name} · Set ${state.set + 1} of ${state.target.sets}`
      : moves[moveIdx + 1]?.name ?? (warm ? exercise().name : "Your practice summary");
    const end = (done) => go(warm ? { ...stage("learn"), warmupDone: done } : { ...stage("save"), cooldownDone: done });
    const proceed = () => {
      if (rest) return go(nextStep(state));
      if (moveIdx + 1 === moves.length) return end(true);
      go({ ...stage(phase, moves[moveIdx + 1].seconds), moveIdx: moveIdx + 1 });
    };
    const name = warm ? "Warm-up" : "Cool-down";
    const tip = rest ? (item().exerciseId === "bike-intervals" && item().note) || "Take a breath and have a sip of water." : move.how;
    mount(
      header(rest ? "Between sets" : `${name} · ${moveIdx + 1} of ${moves.length}`),
      h("section", { class: "quiet-stage" },
        h("h1", {}, rest ? "Rest time" : move.name),
        clockView(rest ? state.target.restSeconds : move.seconds, proceed),
        h("p", { class: "reminder" }, tip),
        h("p", { class: "up-next" }, h("strong", {}, "Next"), next),
        pauseButton(),
        h("button", { class: "quiet compact", onclick: rest ? proceed : () => end(false) }, rest ? "End rest" : `Skip ${name.toLowerCase()}`),
      ),
    );
  }

  function moveHeader(phase) {
    return header(`${phase} · Move ${state.itemIdx + 1} of ${plan.items.length}`);
  }

  function renderLearn() {
    const ex = exercise();
    const current = item();
    const variant = state.version === "normal" ? null : ex[state.version];
    const target = targetFor(current, ex, state.version);
    const hint = guide(ex, current, state.version, target);
    const choose = (version) => {
      go({ version });
      document.querySelector(".versions [aria-pressed=true]").focus({ preventScroll: true });
    };
    demo = demoView(ex, kid, state.version, null, playback, { controls: true });
    const start = h("button", { class: "primary", onclick: () => { beep(760, 90); go(startSet(target, state.set)); } },
      icon("play"), `Start set ${state.set}`);
    const skip = h("button", { class: current.optional ? "secondary" : "quiet compact", onclick: advance },
      current.optional ? "Skip bonus" : "Skip this move");
    mount(
      moveHeader("Learn"),
      h("section", { class: "learn coach" },
        h("h1", {}, ex.name),
        supervision(ex, current, state.version),
        current.optional ? h("p", { class: "bonus" }, h("strong", {}, "Optional. "), current.note, " Skipping earns just as much.") : null,
        demo.element,
        h("div", { class: "versions", role: "group", "aria-label": "Choose your version" },
          VERSIONS.map(([id, label]) => h("button", { "aria-pressed": String(state.version === id), onclick: () => choose(id) }, label))),
        variant ? h("p", { class: "variation" }, variant.name !== ex.name ? h("strong", {}, `${variant.name}. `) : null, variant.how) : null,
        h("div", { class: "learn-target" }, h("strong", {}, targetText(target)),
          h("span", {}, target.sets === 1 ? "1 set" : `${target.sets} sets`)),
        hint ? h("p", { class: "target-note" }, hint) : null,
        h("div", { class: current.optional ? "actions" : "start-actions" }, current.optional ? [skip, start] : [start, skip]),
        h("details", {}, h("summary", {}, variant ? "About the normal version" : "How to do it"),
          h("p", {}, ex.summary), h("ol", {}, ex.steps.map((s) => h("li", {}, s))),
          h("h3", {}, "Remember"), h("ul", {}, ex.cues.map((c) => h("li", {}, c))),
          ex.mistakes.length ? [h("h3", {}, "Watch out for"), h("ul", {}, ex.mistakes.map((m) => h("li", {}, m)))] : null),
      ),
    );
  }

  function renderSet() {
    const ex = exercise();
    const { target, side, set, version, paused } = state;
    const switching = state.phase === "switch";
    const reps = target.mode === "reps";
    const hint = guide(ex, item(), version, target);
    const limb = ex.id === "suitcase-carry" ? "hand" : ex.id === "single-leg-balance" ? "foot" : "side";
    const sideLabel = switching ? `Right ${limb} next` : side ? `${side === "left" ? "Left" : "Right"} ${limb}` : null;
    const next = () => go(nextStep(state));
    demo = demoView(ex, kid, version, switching ? "right" : side, playback, { paused: switching || paused });
    mount(
      moveHeader(paused ? "Paused" : "Do"),
      h("section", { class: "doing coach" },
        h("div", { class: "set-heading" }, h("h1", {}, switching ? "Switch sides" : ex.name),
          h("span", {}, `Set ${set} of ${target.sets}`)),
        supervision(ex, item(), version),
        demo.element,
        h("div", { class: "set-target" },
          sideLabel ? h("strong", { class: "side", role: "status" }, switching ? icon("swap") : null, sideLabel) : null,
          reps ? h("div", { class: "rep-target" }, targetText(target)) : [
            clockView(switching ? 5 : target.seconds, next),
            h("span", { class: "time-target" }, switching ? ex.name : targetText(target)),
          ],
          version !== "normal" && ex[version].name !== ex.name ? h("div", { class: "chosen-version" }, ex[version].name) : null,
          hint && !switching ? h("p", { class: "target-note" }, hint) : null,
        ),
        h("div", { class: "actions" }, pauseButton(),
          reps && !paused ? h("button", { class: "primary", onclick: next }, icon("check"), "Set done") : null),
        h("p", { class: "set-safety" }, reps ? "Put your kit down safely before tapping." : "Stop if it hurts. Tell an adult."),
      ),
    );
  }

  function renderRate() {
    const ex = exercise();
    const review = h("div");
    function replay() {
      demo?.destroy();
      demo = null;
      review.replaceChildren();
      if (state.reflection === "again") {
        demo = demoView(ex, kid, state.version, null, playback, { controls: true });
        const alert = supervision(ex, item(), state.version);
        if (alert) review.append(alert);
        review.append(demo.element);
      }
    }
    function choices(key, heading, options) {
      const buttons = h("div", { class: "choices", role: "group", "aria-label": heading });
      for (const [id, label, face] of options) {
        const select = () => {
          state[key] = id;
          persist();
          for (const other of buttons.children) other.setAttribute("aria-pressed", String(other === button));
          if (key === "reflection") replay();
        };
        const button = h("button", { "aria-pressed": String(state[key] === id), onclick: select },
          face ? h("span", { "aria-hidden": "true" }, face) : null, label);
        buttons.append(button);
      }
      return buttons;
    }
    replay();
    mount(
      moveHeader("Check in"),
      h("section", { class: "coach reflection" },
        h("h1", {}, ex.name),
        h("p", { class: "muted" }, "Put your kit down safely, then check in."),
        h("h2", {}, "How did it feel?"),
        choices("effort", "Effort", EFFORTS),
        h("h2", {}, "How did this cue go?"),
        h("p", { class: "cue" }, icon("flag"), coachingCue(ex, state.version)),
        choices("reflection", "Reflection", REFLECTIONS),
        h("p", { class: "muted" }, "Every answer counts the same."),
        review,
        h("button", { class: "primary", onclick: advance },
          state.itemIdx + 1 < plan.items.length ? "Next move" : plan.cooldown.length ? "Cool-down" : "Finish", icon("next")),
      ),
    );
  }

  async function finish() {
    const back = h("a", { class: "btn primary", href: home }, "Back to clubhouse", icon("next"));
    if (!state.results.some((r) => r.completed || r.practised)) {
      localStorage.removeItem(key);
      mount(topbar(brand()), h("section", { class: "coach receipt" },
        h("h1", {}, "No moves practised yet"), h("p", {}, "You can come back when you're ready."), back));
      return;
    }
    mount(topbar(brand()), h("section", { class: "coach receipt" }, h("h1", {}, "Saving your practice…")));
    let result;
    try {
      result = await api(`/api/kids/${kidId}/sessions`, { method: "POST", body: submission(state) });
      if (!Number.isInteger(result.sessionId)) throw new Error("No save confirmation received.");
    } catch (err) {
      if (location.hash !== route) return;
      mount(topbar(brand()), h("section", { class: "coach receipt" },
        h("h1", {}, "Couldn't confirm your save"),
        h("p", {}, "Your practice is still on this device. Check the connection and try again."),
        h("p", { class: "error", role: "alert" }, err.message),
        h("button", { class: "primary", onclick: finish }, icon("replay"), "Try again"),
        h("a", { class: "bar-link", href: home }, "Retry later in the clubhouse")));
      return;
    }
    if (savedWorkout(kidId, planId)?.attemptId === state.attemptId) localStorage.removeItem(key);
    if (location.hash === route) renderFinish(result, back);
  }
}
