import { ILLUSTRATION_KEYS, illustration } from "./figures.js";
import { ApiError, api, backButton, formatTarget, h, levelText, mount, parentPin, toast, topbar, xpBar } from "./util.js";

const TABS = [
  ["kids", "👧 Kids"],
  ["progress", "📈 Progress"],
  ["plans", "📋 Plans"],
  ["exercises", "🏋️ Exercises"],
];

const papi = (path, opts = {}) => api(path, { ...opts, parent: true });

export async function renderParent(tab, arg) {
  if (!parentPin.get()) return renderGate();
  try {
    await papi("/api/parent/login", { method: "POST" });
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 429)) {
      parentPin.clear();
      return renderGate(err.message);
    }
    throw err;
  }
  const view = { kids: kidsTab, progress: progressTab, plans: plansTab, exercises: exercisesTab }[tab] || kidsTab;
  await view(arg);
}

function shell(active, ...content) {
  mount(
    topbar(
      backButton("#/", "← Kids screen"),
      h("div", { class: "spacer" }),
      h("div", { class: "title" }, "🔒 Parents"),
      h("button", { class: "ghost small", onclick: () => { parentPin.clear(); location.hash = "#/"; } }, "Lock"),
    ),
    h(
      "nav",
      { class: "tabs", role: "tablist" },
      TABS.map(([id, label]) => h("button", { role: "tab", "aria-selected": String(id === active), onclick: () => (location.hash = `#/parent/${id}`) }, label)),
    ),
    ...content,
  );
}

function renderGate(error) {
  const input = h("input", { type: "password", inputmode: "numeric", autocomplete: "off", placeholder: "PIN", "aria-label": "Parent PIN", style: { fontSize: "1.5rem", textAlign: "center" } });
  const submit = async (e) => {
    e.preventDefault();
    parentPin.set(input.value.trim());
    await renderParent("kids");
  };
  mount(
    topbar(backButton("#/", "← Kids screen")),
    h(
      "form",
      { class: "card editor", style: { maxWidth: "420px", margin: "40px auto" }, onsubmit: submit },
      h("h1", {}, "🔒 Parents only"),
      h("p", { class: "muted" }, "Enter the parent PIN to edit plans and see progress."),
      error ? h("p", { class: "error" }, error) : null,
      input,
      h("button", { type: "submit" }, "Unlock"),
    ),
  );
  input.focus();
}

async function guard(fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      parentPin.clear();
      renderGate("PIN expired, please enter it again.");
      return undefined;
    }
    toast(`⚠️ ${err.message}`);
    return undefined;
  }
}

// ---------- kids ----------
async function kidsTab() {
  const [kids, meta] = await Promise.all([api("/api/kids"), api("/api/meta")]);
  const name = h("input", { required: true, maxlength: 30, placeholder: "Name" });
  const age = h("input", { type: "number", min: 3, max: 18, placeholder: "Age" });
  const avatar = h("input", { maxlength: 4, placeholder: "Emoji (optional)" });
  shell(
    "kids",
    meta.parentPinIsDefault ? h("p", { class: "safety" }, "⚠️ You're using the default PIN (1234). Set PARENT_PIN in the container environment.") : null,
    h(
      "div",
      { class: "card" },
      h("h2", {}, "Athletes"),
      kids.length
        ? h(
            "table",
            { class: "data" },
            h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, "Name"), h("th", {}, "Age"), h("th", {}, "Level"), h("th", {}, ""))),
            h("tbody", {}, kids.map((kid) => kidRow(kid))),
          )
        : h("p", { class: "muted" }, "No kids yet. Add one below, or set the KIDS environment variable."),
    ),
    h(
      "form",
      {
        class: "card editor section",
        onsubmit: async (e) => {
          e.preventDefault();
          const ok = await guard(() => papi("/api/parent/kids", { method: "POST", body: { name: name.value, age: age.value || null, avatar: avatar.value || undefined } }));
          if (ok) { toast("Added!"); kidsTab(); }
        },
      },
      h("h2", {}, "Add an athlete"),
      h("div", { class: "inline" }, h("label", {}, "Name", name), h("label", {}, "Age", age), h("label", {}, "Avatar", avatar)),
      h("button", { type: "submit" }, "Add"),
    ),
  );
}

function kidRow(kid) {
  const edit = async () => {
    const name = prompt("Name", kid.name);
    if (name === null) return;
    const age = prompt("Age (leave blank for none)", kid.age ?? "");
    if (age === null) return;
    const avatar = prompt("Avatar emoji", kid.avatar);
    if (await guard(() => papi(`/api/parent/kids/${kid.id}`, { method: "PUT", body: { name, age: age || null, avatar: avatar || kid.avatar } }))) kidsTab();
  };
  const remove = async () => {
    if (!confirm(`Delete ${kid.name} and all their workout history? This can't be undone.`)) return;
    if (await guard(() => papi(`/api/parent/kids/${kid.id}`, { method: "DELETE" }))) kidsTab();
  };
  return h(
    "tr",
    {},
    h("td", { style: { fontSize: "1.8rem" } }, kid.avatar),
    h("td", {}, h("a", { href: `#/parent/progress/${kid.id}` }, kid.name)),
    h("td", {}, kid.age ?? "—"),
    h("td", {}, `L${kid.progress.level.level} ${kid.progress.level.name} · ${kid.progress.workouts} workouts`),
    h("td", {}, h("div", { class: "row", style: { justifyContent: "flex-end" } }, h("button", { class: "small secondary", onclick: edit }, "Edit"), h("button", { class: "small danger", onclick: remove }, "Delete"))),
  );
}

// ---------- progress ----------
function historyMove(move) {
  const check = { "got-it": "Got it", practising: "Still practising", again: "Show me again" }[move.reflection];
  const partial = move.setsDone ? `${move.setsDone} set${move.setsDone === 1 ? "" : "s"}` : "part of a set";
  const status = move.completed ? "✓" : move.practised ? partial : "Skipped";
  const details = [move.version !== "normal" && move.version, move.effort?.replace("-", " "), check].filter(Boolean);
  return h("div", { class: move.practised ? "" : "muted" }, `${status} ${move.name}`, details.length ? ` — ${details.join(" · ")}` : "");
}

async function progressTab(arg) {
  const kids = await api("/api/kids");
  if (!kids.length) return shell("progress", h("p", { class: "card" }, "No kids yet."));
  const kidId = Number(arg) || kids[0].id;
  const [progress, history] = await Promise.all([api(`/api/kids/${kidId}/progress`), papi(`/api/parent/kids/${kidId}/history`)]);
  const { kid, level, streak, stats, badges } = progress;
  const effortCounts = { easy: 0, "just-right": 0, hard: 0 };
  for (const s of history) for (const e of s.exercises) if (e.effort) effortCounts[e.effort]++;
  const hardList = {};
  for (const s of history.slice(0, 20)) for (const e of s.exercises) if (e.effort === "hard") hardList[e.name] = (hardList[e.name] || 0) + 1;

  shell(
    "progress",
    h("div", { class: "tabs" }, kids.map((k) => h("button", { class: "small", "aria-selected": String(k.id === kidId), onclick: () => (location.hash = `#/parent/progress/${k.id}`) }, `${k.avatar} ${k.name}`))),
    h(
      "div",
      { class: "card" },
      h("h2", {}, `${kid.avatar} ${kid.name}`),
      h("div", { class: "pill" }, `Level ${level.level} · ${level.name} · ${level.xp} XP`),
      xpBar(level),
      h("p", { class: "muted" }, levelText(level)),
      h(
        "div",
        { class: "stats" },
        h("div", { class: "stat" }, h("b", {}, stats.totalWorkouts), "workouts"),
        h("div", { class: "stat" }, h("b", {}, `${streak.thisWeek}/${streak.goal}`), "practice days this week"),
        h("div", { class: "stat" }, h("b", {}, `${streak.current} / ${streak.best}`), "streak / best"),
        h("div", { class: "stat" }, h("b", {}, stats.totalGoodForm), "form check-ins"),
        h("div", { class: "stat" }, h("b", {}, `${effortCounts.easy}/${effortCounts["just-right"]}/${effortCounts.hard}`), "easy/right/hard"),
        h("div", { class: "stat" }, h("b", {}, badges.filter((b) => b.earnedAt).length), "badges"),
      ),
      Object.keys(hardList).length
        ? h("p", { class: "notice", style: { marginTop: "12px" } }, "Rated hard recently: ", Object.entries(hardList).map(([n, c]) => `${n} (${c})`).join(", "), ". Consider the easier version or checking technique together.")
        : null,
    ),
    h(
      "div",
      { class: "card section" },
      h("h2", {}, "History"),
      history.length
        ? h(
            "table",
            { class: "data" },
            h("thead", {}, h("tr", {}, h("th", {}, "When"), h("th", {}, "Plan"), h("th", {}, "Exercises and check-ins"), h("th", {}, "XP"), h("th", {}, ""))),
            h(
              "tbody",
              {},
              history.map((s) =>
                h(
                  "tr",
                  {},
                  h("td", {}, new Date(s.completedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })),
                  h("td", {}, s.planName, s.finished ? null : h("div", {}, "Partial practice"),
                    h("div", { class: "tiny muted" }, `${s.warmupDone ? "✓" : "✗"} warm-up · ${s.cooldownDone ? "✓" : "✗"} cool-down`)),
                  h("td", {}, s.exercises.map(historyMove)),
                  h("td", {}, `+${s.xp}`),
                  h("td", {}, h("button", {
                    class: "small danger",
                    onclick: async () => {
                      if (confirm("Delete this workout from history?") && (await guard(() => papi(`/api/parent/sessions/${s.id}`, { method: "DELETE" })))) progressTab(kidId);
                    },
                  }, "Delete")),
                ),
              ),
            ),
          )
        : h("p", { class: "muted" }, "No workouts yet."),
    ),
  );
}

// ---------- plans ----------
async function plansTab(arg) {
  if (arg) return planEditor(arg);
  const plans = await api("/api/plans");
  shell(
    "plans",
    h(
      "div",
      { class: "row", style: { justifyContent: "flex-start", marginBottom: "12px" } },
      h("a", { class: "btn", href: "#/parent/plans/new" }, "＋ New plan"),
      h("a", { class: "btn secondary", href: "#/print/all" }, "🖨 Print all plans"),
    ),
    h(
      "div",
      { class: "grid plans" },
      plans.map((p) =>
        h(
          "div",
          { class: "card plan-card", style: { "--plan": p.color } },
          h("span", { class: "emoji" }, p.emoji),
          h("span", { class: "name" }, p.name),
          h("span", { class: "muted" }, `${p.items.length} exercises · ~${p.minutes} min${p.isStarter ? " · starter" : ""}`),
          h("div", { class: "row", style: { justifyContent: "flex-start" } }, h("a", { class: "btn small", href: `#/parent/plans/${p.id}` }, "Edit"), h("a", { class: "btn small secondary", href: `#/print/${p.id}` }, "Print")),
        ),
      ),
    ),
  );
}

const movesToText = (moves) => moves.map((m) => [m.name, m.seconds, m.how || ""].join(" | ").replace(/ \| $/, "")).join("\n");
const textToMoves = (text) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [name, seconds, ...how] = l.split("|").map((s) => s.trim());
      return { name, seconds: Number.parseInt(seconds, 10) || 30, how: how.join(" | ") || undefined };
    });
const lines = (text) => text.split("\n").map((l) => l.trim()).filter(Boolean);

async function planEditor(planId) {
  const isNew = planId === "new";
  const [exercises, data] = await Promise.all([api("/api/exercises"), isNew ? null : api(`/api/plans/${planId}`)]);
  const plans = isNew ? [] : await api("/api/plans");
  const isStarter = plans.find((p) => p.id === planId)?.isStarter;
  const draft = data
    ? structuredClone(data.plan)
    : { id: "", name: "", emoji: "💪", color: "#2563eb", focus: "", description: "", minutes: 20, equipment: [], warmup: [], items: [], cooldown: [] };
  const exById = Object.fromEntries(exercises.map((e) => [e.id, e]));

  const field = (label, key, attrs = {}) => {
    const input = h(attrs.tag || "input", { ...attrs, tag: undefined, value: draft[key] ?? "", oninput: (e) => (draft[key] = attrs.type === "number" ? Number(e.target.value) : e.target.value) });
    if (attrs.tag === "textarea") input.value = draft[key] ?? "";
    return h("label", {}, label, input);
  };
  const equipment = h("input", { value: draft.equipment.join(", ") });
  const warmup = h("textarea", { rows: 5 });
  warmup.value = movesToText(draft.warmup);
  const cooldown = h("textarea", { rows: 5 });
  cooldown.value = movesToText(draft.cooldown);
  const adultNote = h("textarea", { rows: 2 });
  adultNote.value = draft.adultNote || "";
  const itemsBox = h("div", { class: "grid" });

  function renderItems() {
    itemsBox.replaceChildren(
      ...draft.items.map((item, i) => {
        const set = (patch) => { Object.assign(item, patch); renderItems(); };
        const num = (key, min, max) => h("input", { type: "number", min, max, value: item[key] ?? "", oninput: (e) => (item[key] = Number(e.target.value)) });
        const exSelect = h("select", { onchange: (e) => set({ exerciseId: e.target.value }) }, exercises.map((e) => h("option", { value: e.id, selected: e.id === item.exerciseId }, e.name)));
        const mode = h("select", { onchange: (e) => set(e.target.value === "time" ? { mode: "time", seconds: item.seconds || 30, reps: undefined } : { mode: "reps", reps: item.reps || 10, seconds: undefined }) },
          h("option", { value: "reps", selected: item.mode === "reps" }, "Reps"), h("option", { value: "time", selected: item.mode === "time" }, "Time"));
        const note = h("input", { value: item.note || "", placeholder: "Note (optional)", oninput: (e) => (item.note = e.target.value || undefined) });
        const optional = h("input", { type: "checkbox", checked: !!item.optional, onchange: (e) => (item.optional = e.target.checked || undefined) });
        const move = (d) => { const j = i + d; if (j < 0 || j >= draft.items.length) return; [draft.items[i], draft.items[j]] = [draft.items[j], draft.items[i]]; renderItems(); };
        return h(
          "div",
          { class: "item-row" },
          h("div", { class: "inline" }, h("label", {}, `${i + 1}. Exercise`, exSelect), h("label", {}, "Type", mode),
            h("label", {}, "Sets", num("sets", 1, 6)),
            item.mode === "time" ? h("label", {}, "Seconds", num("seconds", 5, 600)) : h("label", {}, "Reps", num("reps", 1, 30)),
            h("label", {}, "Rest (sec)", num("restSeconds", 0, 300))),
          h("div", { class: "inline" }, h("label", {}, "Note", note), h("label", { class: "check" }, optional, "Optional bonus")),
          h("div", { class: "row", style: { justifyContent: "flex-start" } },
            h("button", { type: "button", class: "small ghost", onclick: () => move(-1) }, "↑"),
            h("button", { type: "button", class: "small ghost", onclick: () => move(1) }, "↓"),
            h("button", { type: "button", class: "small danger", onclick: () => { draft.items.splice(i, 1); renderItems(); } }, "Remove"),
            h("span", { class: "muted tiny" }, exById[item.exerciseId] ? `${exById[item.exerciseId].equipment.join(", ")} · ${formatTarget(item)}` : "")),
        );
      }),
      h("button", { type: "button", class: "secondary", onclick: () => { draft.items.push({ exerciseId: exercises[0].id, mode: "reps", sets: 2, reps: 10, restSeconds: 30 }); renderItems(); } }, "＋ Add exercise"),
    );
  }
  renderItems();

  const save = async (e) => {
    e.preventDefault();
    draft.equipment = equipment.value.split(",").map((s) => s.trim()).filter(Boolean);
    draft.warmup = textToMoves(warmup.value);
    draft.cooldown = textToMoves(cooldown.value);
    draft.adultNote = adultNote.value.trim() || undefined;
    const saved = await guard(() => (isNew ? papi("/api/parent/plans", { method: "POST", body: draft }) : papi(`/api/parent/plans/${planId}`, { method: "PUT", body: draft })));
    if (saved) { toast("Saved ✓"); location.hash = "#/parent/plans"; }
  };

  shell(
    "plans",
    h(
      "form",
      { class: "card editor", onsubmit: save },
      h("div", { class: "row", style: { justifyContent: "space-between" } }, h("h2", {}, isNew ? "New plan" : `Edit: ${draft.name}`), backButton("#/parent/plans")),
      isNew ? field("ID (lowercase-with-dashes)", "id", { required: true, pattern: "[a-z0-9][a-z0-9-]*" }) : null,
      h("div", { class: "inline" }, field("Name", "name", { required: true }), field("Emoji", "emoji"), field("Colour", "color", { type: "color" }), field("Minutes", "minutes", { type: "number", min: 5, max: 90 })),
      field("Focus (one line)", "focus", { required: true }),
      field("Description", "description", { tag: "textarea", required: true }),
      h("label", {}, "Equipment (comma separated)", equipment),
      h("label", {}, "Note for grown-ups (optional)", adultNote),
      h("label", {}, "Warm-up — one per line: name | seconds | how", warmup),
      h("h3", {}, "Exercises"),
      itemsBox,
      h("label", {}, "Cool-down — one per line: name | seconds | how", cooldown),
      h(
        "div",
        { class: "row", style: { justifyContent: "flex-start" } },
        h("button", { type: "submit", class: "good" }, "Save plan"),
        isStarter ? h("button", { type: "button", class: "secondary", onclick: async () => { if (confirm("Reset this plan to the starter version?") && (await guard(() => papi(`/api/parent/plans/${planId}/reset`, { method: "POST" })))) { toast("Reset ✓"); planEditor(planId); } } }, "Reset to starter") : null,
        isNew ? null : h("button", { type: "button", class: "danger", onclick: async () => { if (confirm("Delete this plan? Past workouts stay in history.") && (await guard(() => papi(`/api/parent/plans/${planId}`, { method: "DELETE" })))) location.hash = "#/parent/plans"; } }, "Delete plan"),
      ),
    ),
  );
}

// ---------- exercises ----------
async function exercisesTab(arg) {
  if (arg) return exerciseEditor(arg);
  const exercises = await api("/api/exercises");
  shell(
    "exercises",
    h("div", { class: "row", style: { justifyContent: "flex-start", marginBottom: "12px" } }, h("a", { class: "btn", href: "#/parent/exercises/new" }, "＋ New exercise")),
    h(
      "ul",
      { class: "ex-list" },
      exercises.map((ex) =>
        h(
          "li",
          {},
          h("div", { class: "thumb", html: illustration(ex.illustration, { title: ex.name, exerciseId: ex.id }) }),
          h("div", { style: { flex: 1 } }, h("strong", {}, ex.name), h("div", { class: "muted tiny" }, ex.equipment.join(", ")), ex.adultWatch ? h("div", { class: "tiny" }, "👀 adult watching") : null),
          h("a", { class: "btn small", href: `#/parent/exercises/${ex.id}` }, "Edit"),
        ),
      ),
    ),
  );
}

async function exerciseEditor(id) {
  const isNew = id === "new";
  const exercises = await api("/api/exercises");
  const existing = exercises.find((e) => e.id === id);
  const ex = existing
    ? structuredClone(existing)
    : { id: "", name: "", equipment: [], illustration: "squat", summary: "", steps: [], cues: [], mistakes: [], easier: { name: "", how: "" }, harder: { name: "", how: "" } };

  const input = (value, attrs = {}) => h("input", { value: value ?? "", ...attrs });
  const area = (value, rows = 4) => { const t = h("textarea", { rows }); t.value = value ?? ""; return t; };
  const targets = (label, variant) => {
    const seconds = input(variant.seconds, { type: "number", min: 5, max: 600, placeholder: "Plan" });
    const reps = input(variant.reps, { type: "number", min: 1, max: 30, placeholder: "Plan" });
    const side = h("select", {},
      h("option", { value: "" }, "As usual"),
      h("option", { value: "both", selected: variant.perSide === false }, "Together"),
      h("option", { value: "each", selected: variant.perSide === true }, "Each side"));
    return {
      fields: h("div", { class: "inline" },
        h("label", {}, `${label} seconds`, seconds), h("label", {}, `${label} reps`, reps), h("label", {}, "Sides", side)),
      values: () => ({
        seconds: seconds.value ? Number(seconds.value) : undefined,
        reps: reps.value ? Number(reps.value) : undefined,
        perSide: side.value ? side.value === "each" : undefined,
      }),
    };
  };
  const easier = targets("Easier", ex.easier);
  const harder = targets("Harder", ex.harder);
  const f = {
    id: input(ex.id, { required: true, pattern: "[a-z0-9][a-z0-9-]*" }),
    name: input(ex.name, { required: true }),
    equipment: input(ex.equipment.join(", ")),
    summary: area(ex.summary, 2),
    steps: area(ex.steps.join("\n"), 6),
    cues: area(ex.cues.join("\n"), 3),
    mistakes: area(ex.mistakes.join("\n"), 3),
    easierName: input(ex.easier.name, { required: true }),
    easierHow: area(ex.easier.how, 2),
    harderName: input(ex.harder.name, { required: true }),
    harderHow: area(ex.harder.how, 2),
    safety: area(ex.safety || "", 2),
    perSide: h("input", { type: "checkbox", checked: !!ex.perSide }),
    adultWatch: h("input", { type: "checkbox", checked: !!ex.adultWatch }),
  };
  let picked = ex.illustration;
  const gallery = h("div", { class: "gallery" });
  const renderGallery = () =>
    gallery.replaceChildren(
      ...ILLUSTRATION_KEYS.map((key) => h("button", { type: "button", "aria-pressed": String(key === picked), onclick: () => { picked = key; renderGallery(); } }, h("div", { html: illustration(key) }), key)),
    );
  renderGallery();

  const save = async (e) => {
    e.preventDefault();
    const body = {
      id: isNew ? f.id.value.trim() : ex.id,
      name: f.name.value,
      equipment: f.equipment.value.split(",").map((s) => s.trim()).filter(Boolean),
      illustration: picked,
      summary: f.summary.value,
      steps: lines(f.steps.value),
      cues: lines(f.cues.value),
      mistakes: lines(f.mistakes.value),
      easier: { name: f.easierName.value, how: f.easierHow.value, ...easier.values() },
      harder: { name: f.harderName.value, how: f.harderHow.value, ...harder.values() },
      perSide: f.perSide.checked,
      adultWatch: f.adultWatch.checked,
      safety: f.safety.value,
    };
    const saved = await guard(() => (isNew ? papi("/api/parent/exercises", { method: "POST", body }) : papi(`/api/parent/exercises/${ex.id}`, { method: "PUT", body })));
    if (saved) { toast("Saved ✓"); location.hash = "#/parent/exercises"; }
  };

  const starter = existing?.isStarter;
  shell(
    "exercises",
    h(
      "form",
      { class: "card editor", onsubmit: save },
      h("div", { class: "row", style: { justifyContent: "space-between" } }, h("h2", {}, isNew ? "New exercise" : `Edit: ${ex.name}`), backButton("#/parent/exercises")),
      h("p", { class: "notice" }, "Keep it technique-first: light loads, 8-12 reps, and progress with better control rather than more weight."),
      isNew ? h("label", {}, "ID (lowercase-with-dashes)", f.id) : null,
      h("div", { class: "inline" }, h("label", {}, "Name", f.name), h("label", {}, "Equipment (comma separated)", f.equipment)),
      h("label", {}, "Short summary", f.summary),
      h("label", {}, "Steps — one per line", f.steps),
      h("label", {}, "Technique cues (2-3) — one per line", f.cues),
      h("label", {}, "Common mistakes — one per line", f.mistakes),
      h("div", { class: "inline" }, h("label", {}, "Easier version", f.easierName), h("label", {}, "How", f.easierHow)),
      h("div", { class: "inline" }, h("label", {}, "Harder version", f.harderName), h("label", {}, "How", f.harderHow)),
      h("details", { open: [ex.easier, ex.harder].some((v) => v.seconds || v.reps || v.perSide !== undefined) },
        h("summary", {}, "Version targets (optional)"),
        h("p", { class: "muted tiny" }, "These change the counter or timer. Keep the instructions above in sync."),
        easier.fields, harder.fields),
      h("label", {}, "Safety note (optional)", f.safety),
      h("div", { class: "row", style: { justifyContent: "flex-start" } }, h("label", { class: "check" }, f.perSide, "Each side"), h("label", { class: "check" }, f.adultWatch, "Adult should watch")),
      h("h3", {}, "Illustration"),
      gallery,
      h(
        "div",
        { class: "row", style: { justifyContent: "flex-start" } },
        h("button", { type: "submit", class: "good" }, "Save exercise"),
        starter ? h("button", { type: "button", class: "secondary", onclick: async () => { if (confirm("Reset to the starter version?") && (await guard(() => papi(`/api/parent/exercises/${ex.id}/reset`, { method: "POST" })))) { toast("Reset ✓"); exerciseEditor(ex.id); } } }, "Reset to starter") : null,
        isNew ? null : h("button", { type: "button", class: "danger", onclick: async () => { if (confirm("Delete this exercise?") && (await guard(() => papi(`/api/parent/exercises/${ex.id}`, { method: "DELETE" })))) location.hash = "#/parent/exercises"; } }, "Delete"),
      ),
    ),
  );
}
