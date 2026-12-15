import { illustration } from "./figures.js";
import { SAFETY_TIPS, api, beep, clock, formatTarget, h, levelText, mount, topbar, xpBar } from "./util.js";

let activeTimer = null;
function stopTimer() {
  if (activeTimer) clearInterval(activeTimer);
  activeTimer = null;
}
window.addEventListener("hashchange", stopTimer);

const EFFORTS = [
  { id: "easy", emoji: "😌", label: "Easy" },
  { id: "just-right", emoji: "😊", label: "Just right" },
  { id: "hard", emoji: "😅", label: "Hard" },
];

const storageKey = (kidId, planId) => `kids-gym.workout.${kidId}.${planId}`;

/** A countdown ring. Calls onDone once when it reaches zero. */
function countdown(seconds, { rest = false, autoStart = false, onDone }) {
  let remaining = seconds;
  let running = false;
  let endsAt = 0;
  const number = h("div", { class: "big-number" }, clock(remaining));
  const ring = h("div", { class: `timer-ring${rest ? " rest" : ""}`, role: "timer", "aria-live": "off" }, h("div", {}, number));
  const toggle = h("button", { class: rest ? "secondary" : "", onclick: () => (running ? pause() : start()) }, "▶ Start");
  const paint = () => {
    number.textContent = clock(Math.ceil(remaining));
    ring.style.setProperty("--p", String(1 - remaining / seconds));
  };
  function tick() {
    remaining = Math.max(0, (endsAt - Date.now()) / 1000);
    paint();
    if (remaining <= 3.05 && remaining > 0 && Math.abs(remaining - Math.round(remaining)) < 0.13) beep(660, 90);
    if (remaining <= 0) {
      stopTimer();
      running = false;
      toggle.textContent = "✓ Done";
      toggle.disabled = true;
      beep(990, 350);
      onDone?.();
    }
  }
  function start() {
    stopTimer();
    running = true;
    endsAt = Date.now() + remaining * 1000;
    toggle.textContent = "⏸ Pause";
    activeTimer = setInterval(tick, 125);
  }
  function pause() {
    stopTimer();
    running = false;
    toggle.textContent = "▶ Keep going";
  }
  paint();
  if (autoStart) start();
  return h("div", { class: "counter-box" }, ring, h("div", { class: "row" }, toggle));
}

function progressDots(total, current) {
  return h(
    "div",
    { class: "progress-dots", "aria-label": `Exercise ${current + 1} of ${total}` },
    Array.from({ length: total }, (_, i) => h("span", { class: i < current ? "done" : i === current ? "current" : "" })),
  );
}

export async function renderWorkout(kidId, planId) {
  const [{ plan, exercises }, progress] = await Promise.all([api(`/api/plans/${planId}`), api(`/api/kids/${kidId}/progress`)]);
  const kid = progress.kid;
  const key = storageKey(kidId, planId);
  const saved = JSON.parse(sessionStorage.getItem(key) || "null");
  const state = saved && saved.planId === planId ? saved : {
    planId,
    phase: plan.warmup.length ? "warmup" : "exercise",
    warmIdx: 0,
    itemIdx: 0,
    set: 1,
    version: "normal",
    warmupDone: false,
    cooldownDone: false,
    results: [],
    pending: null,
  };
  const save = () => sessionStorage.setItem(key, JSON.stringify(state));

  const header = (label) =>
    topbar(
      h("button", {
        class: "ghost small",
        onclick: () => {
          if (confirm("Stop this workout? Your progress in it won't be saved.")) {
            sessionStorage.removeItem(key);
            location.hash = `#/kid/${kidId}`;
          }
        },
      }, "✕ Stop"),
      h("div", { class: "spacer" }),
      h("div", { class: "title" }, `${kid.avatar} ${label}`),
    );

  function go(patch) {
    stopTimer();
    Object.assign(state, patch);
    save();
    render();
  }

  function render() {
    switch (state.phase) {
      case "warmup":
        return renderMoves("warmup");
      case "exercise":
        return renderExercise();
      case "rest":
        return renderRest();
      case "rate":
        return renderRate();
      case "cooldown":
        return renderMoves("cooldown");
      default:
        return finish();
    }
  }

  function renderMoves(kind) {
    const list = kind === "warmup" ? plan.warmup : plan.cooldown;
    const idx = kind === "warmup" ? state.warmIdx : state.coolIdx ?? 0;
    const move = list[idx];
    const isLast = idx >= list.length - 1;
    const next = () => {
      if (!isLast) return go(kind === "warmup" ? { warmIdx: idx + 1 } : { coolIdx: idx + 1 });
      if (kind === "warmup") go({ phase: "exercise", warmupDone: true });
      else go({ phase: "done", cooldownDone: true });
    };
    const skipAll = () => (kind === "warmup" ? go({ phase: "exercise", warmupDone: false }) : go({ phase: "done", cooldownDone: false }));
    mount(
      header(kind === "warmup" ? "Warm-up" : "Cool-down"),
      h(
        "div",
        { class: "runner" },
        progressDots(list.length, idx),
        h(
          "div",
          { class: "card" },
          h("p", { class: "muted" }, `${kind === "warmup" ? "Warm-up" : "Cool-down"} ${idx + 1} of ${list.length}`),
          h("h1", {}, move.name),
          move.how ? h("p", { style: { fontSize: "1.2rem" } }, move.how) : null,
          kind === "warmup" && idx === 0 ? h("div", { class: "safety" }, h("strong", {}, "Remember: "), SAFETY_TIPS.join(" ")) : null,
          countdown(move.seconds, { onDone: () => nextBtn.classList.add("good") }),
        ),
        h(
          "div",
          { class: "row" },
          (nextBtn = h("button", { class: "big", onclick: next }, isLast ? (kind === "warmup" ? "On to the workout ▶" : "Finish 🎉") : "Next ▶")),
        ),
        h("div", { class: "row" }, h("button", { class: "ghost small", onclick: skipAll }, kind === "warmup" ? "Skip warm-up" : "Skip cool-down")),
      ),
    );
  }
  let nextBtn;

  function currentItem() {
    const item = plan.items[state.itemIdx];
    return { item, ex: exercises[item.exerciseId] };
  }

  function afterItem(result) {
    const results = [...state.results, result];
    const nextIdx = state.itemIdx + 1;
    if (nextIdx < plan.items.length) go({ results, itemIdx: nextIdx, set: 1, version: "normal", phase: "exercise" });
    else go({ results, phase: plan.cooldown.length ? "cooldown" : "done", coolIdx: 0 });
  }

  function renderExercise() {
    const { item, ex } = currentItem();
    const firstSet = state.set === 1;
    const variation = state.version === "easier" ? ex.easier : state.version === "harder" ? ex.harder : null;
    const setDone = () => {
      beep(880, 150);
      if (state.set < item.sets) go({ phase: item.restSeconds > 0 ? "rest" : "exercise", set: item.restSeconds > 0 ? state.set : state.set + 1 });
      else go({ phase: "rate", pending: { effort: null, goodForm: false } });
    };

    let action;
    if (item.mode === "reps") {
      let count = 0;
      const target = item.reps;
      const btn = h("button", {
        class: "tap-counter",
        "aria-label": "Tap to count a rep",
        onclick: () => {
          count++;
          btn.textContent = String(count);
          if (count >= target) {
            btn.classList.add("done");
            doneBtn.classList.add("good");
          }
        },
      }, "0");
      const doneBtn = h("button", { class: "big", onclick: setDone }, "Set done ✓");
      action = h(
        "div",
        { class: "counter-box" },
        h("div", { class: "target" }, `Goal: ${target} reps${ex.perSide ? " each side" : ""}`),
        btn,
        h("div", { class: "muted" }, "Tap the circle for every good rep"),
        doneBtn,
      );
    } else {
      const doneBtn = h("button", { class: "big", onclick: setDone }, "Set done ✓");
      action = h(
        "div",
        {},
        h("div", { class: "target", style: { textAlign: "center" } }, `${item.seconds} seconds${ex.perSide ? " each side" : ""}`),
        countdown(item.seconds, { onDone: () => doneBtn.classList.add("good") }),
        h("div", { class: "row" }, doneBtn),
      );
    }

    const versionBtn = (id, label) =>
      h("button", { class: "secondary", "aria-pressed": String(state.version === id), onclick: () => go({ version: id }) }, label);

    mount(
      header(plan.name),
      h(
        "div",
        { class: "runner" },
        progressDots(plan.items.length, state.itemIdx),
        h(
          "div",
          { class: "card" },
          h(
            "div",
            { class: "ex-head" },
            h("div", {}, h("h1", {}, ex.name), h("div", { class: "muted" }, ex.summary)),
            h("span", { class: "pill" }, `Set ${state.set} of ${item.sets}`),
          ),
          item.optional
            ? h("div", { class: "safety", style: { marginTop: "12px" } }, h("strong", {}, "⭐ Bonus skill. "), item.note || "Only if an adult says it's OK.")
            : item.note
              ? h("p", { class: "notice", style: { marginTop: "12px" } }, item.note)
              : null,
          ex.adultWatch ? h("div", { class: "adult", style: { marginTop: "12px" } }, "👀 Get an adult to watch this one, especially the first few times.") : null,
          ex.safety ? h("p", { class: "safety", style: { marginTop: "12px" } }, ex.safety) : null,
          h("div", { class: "figure-box", html: illustration(ex.illustration, { title: ex.name }) }),
          h("h3", {}, "Remember"),
          h("ul", { class: "cues" }, ex.cues.map((c) => h("li", {}, c))),
        ),
        h(
          "div",
          { class: "grid two" },
          h("details", { open: firstSet }, h("summary", {}, "📋 How to do it"), h("ol", {}, ex.steps.map((s) => h("li", {}, s)))),
          ex.mistakes.length ? h("details", {}, h("summary", {}, "🚫 Watch out for"), h("ul", { class: "mistakes" }, ex.mistakes.map((m) => h("li", {}, m)))) : null,
        ),
        h(
          "div",
          { class: "card" },
          h("h3", {}, "Pick your version"),
          h("div", { class: "versions" }, versionBtn("easier", "🐢 Easier"), versionBtn("normal", "👍 Normal"), versionBtn("harder", "🚀 Harder")),
          variation ? h("p", { class: "notice", style: { marginTop: "10px" } }, h("strong", {}, `${variation.name}: `), variation.how) : null,
        ),
        h("div", { class: "card" }, action),
        h(
          "div",
          { class: "row" },
          h("button", {
            class: "ghost small",
            onclick: () => {
              if (confirm(`Skip ${ex.name}?`)) afterItem({ exerciseId: ex.id, completed: false, goodForm: false, effort: null });
            },
          }, item.optional ? "Skip bonus skill" : "Skip this exercise"),
        ),
      ),
    );
  }

  function renderRest() {
    const { item, ex } = currentItem();
    const next = () => go({ phase: "exercise", set: state.set + 1 });
    mount(
      header(plan.name),
      h(
        "div",
        { class: "runner" },
        h(
          "div",
          { class: "card", style: { textAlign: "center" } },
          h("h1", {}, "Rest time 💧"),
          h("p", {}, `Shake it out and have a sip of water. Next: ${ex.name}, set ${state.set + 1} of ${item.sets}.`),
          countdown(item.restSeconds, { rest: true, autoStart: true, onDone: next }),
          h("h3", {}, "Next set, remember:"),
          h("ul", { class: "cues" }, ex.cues.map((c) => h("li", {}, c))),
        ),
        h("div", { class: "row" }, h("button", { class: "big", onclick: next }, "I'm ready ▶")),
      ),
    );
  }

  function renderRate() {
    const { ex } = currentItem();
    const pending = state.pending || { effort: null, goodForm: false };
    const set = (patch) => {
      state.pending = { ...pending, ...patch };
      save();
      renderRate();
    };
    mount(
      header(plan.name),
      h(
        "div",
        { class: "runner" },
        h(
          "div",
          { class: "card" },
          h("h1", {}, `How did ${ex.name} feel?`),
          h(
            "div",
            { class: "effort" },
            EFFORTS.map((e) =>
              h("button", { "aria-pressed": String(pending.effort === e.id), onclick: () => set({ effort: e.id }) }, h("span", { class: "e", "aria-hidden": "true" }, e.emoji), e.label),
            ),
          ),
        ),
        h(
          "div",
          { class: "card" },
          h("h2", {}, "Form check"),
          h("p", {}, "Did you remember all of these?"),
          h("ul", { class: "cues" }, ex.cues.map((c) => h("li", {}, c))),
          h(
            "button",
            { class: "form-tick", style: { marginTop: "12px" }, "aria-pressed": String(pending.goodForm), onclick: () => set({ goodForm: !pending.goodForm }) },
            pending.goodForm ? "✅ I used good form!" : "⬜ Tick if you used good form",
          ),
          h("p", { class: "muted tiny", style: { marginTop: "8px" } }, "Be honest — it's fine if it wasn't perfect yet. That's how we get better!"),
        ),
        h(
          "div",
          { class: "row" },
          h("button", {
            class: "big good",
            onclick: () => afterItem({ exerciseId: ex.id, completed: true, goodForm: pending.goodForm, effort: pending.effort }),
          }, state.itemIdx + 1 < plan.items.length ? "Next exercise ▶" : plan.cooldown.length ? "Cool-down ▶" : "Finish 🎉"),
        ),
      ),
    );
  }

  async function finish() {
    mount(header(plan.name), h("div", { class: "card summary" }, h("h1", {}, "Saving your workout…")));
    let result;
    try {
      result = await api(`/api/kids/${kidId}/sessions`, {
        method: "POST",
        body: { planId, warmupDone: state.warmupDone, cooldownDone: state.cooldownDone, results: state.results },
      });
    } catch (err) {
      mount(
        header(plan.name),
        h("div", { class: "card summary" }, h("h1", {}, "Couldn't save 😬"), h("p", { class: "error" }, err.message), h("button", { class: "big", onclick: finish }, "Try again")),
      );
      return;
    }
    sessionStorage.removeItem(key);
    beep(660, 120);
    setTimeout(() => beep(990, 250), 140);
    const goodForm = state.results.filter((r) => r.completed && r.goodForm).length;
    const done = state.results.filter((r) => r.completed).length;
    mount(
      topbar(h("div", { class: "title" }, `${kid.avatar} ${kid.name}`)),
      h(
        "div",
        { class: "runner summary" },
        h(
          "div",
          { class: "card" },
          h("h1", {}, "Workout complete! 🎉"),
          h("div", { class: "xp" }, `+${result.xpEarned} XP`),
          result.levelUp ? h("div", { class: "levelup" }, `⬆️ Level up! You're now Level ${result.level.level}: ${result.level.name}`) : null,
          h("p", {}, `Level ${result.level.level} · ${result.level.name}`),
          xpBar(result.level),
          h("p", { class: "muted" }, `${result.totalXp} XP total · ${levelText(result.level)}`),
          h("ul", { class: "breakdown" }, result.breakdown.map((b) => h("li", {}, h("span", {}, b.label), h("strong", {}, `+${b.xp}`)))),
        ),
        h(
          "div",
          { class: "card" },
          h("h2", {}, "This week"),
          h("p", { style: { fontSize: "1.3rem" } }, `${result.streak.thisWeek} of ${result.streak.goal} workouts ${result.streak.thisWeek >= result.streak.goal ? "✅ Goal reached!" : ""}`),
          h(
            "p",
            {},
            result.streak.current > 0
              ? `🔥 ${result.streak.current} week streak`
              : `🔥 Do ${result.streak.goal} workouts a week to start a streak`,
            ` · ⭐ good form on ${goodForm} of ${done} exercises`,
          ),
        ),
        result.newBadges.length
          ? h(
              "div",
              { class: "card" },
              h("h2", {}, result.newBadges.length > 1 ? "New badges!" : "New badge!"),
              h(
                "div",
                { class: "badges" },
                result.newBadges.map((b) => h("div", { class: "badge new" }, h("span", { class: "icon", "aria-hidden": "true" }, b.emoji), h("span", { class: "bname" }, b.name), h("div", { class: "tiny muted" }, b.description))),
              ),
            )
          : null,
        h("p", {}, "💧 Have a drink of water. Great job!"),
        h("div", { class: "row" }, h("a", { class: "btn big", href: `#/kid/${kidId}` }, "Back to my page")),
      ),
    );
  }

  render();
}
