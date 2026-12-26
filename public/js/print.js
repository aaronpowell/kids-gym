import { illustration } from "./figures.js";
import { SAFETY_TIPS, api, formatSeconds, formatTarget, h, mount, topbar } from "./util.js";

function planSheet(plan, exercises, sessionsPerWeek) {
  const adult = plan.items.some((i) => exercises[i.exerciseId].adultWatch);
  const rows = [];
  for (let week = 1; week <= 4; week++) {
    for (let s = 1; s <= sessionsPerWeek; s++) {
      rows.push(
        h(
          "tr",
          {},
          h("th", { scope: "row" }, s === 1 ? `Week ${week}` : ""),
          h("td", { class: "date" }),
          plan.items.map(() => h("td", { class: "tick" }, h("span", { class: "box" }))),
          h("td", { class: "tick" }, h("span", { class: "box" })),
          h("td", { class: "felt" }, "E  ·  J  ·  H"),
        ),
      );
    }
  }
  return h(
    "article",
    { class: "sheet" },
    h(
      "header",
      { class: "sheet-head" },
      h("div", {}, h("h1", {}, `${plan.emoji} ${plan.name}`), h("p", { class: "focus" }, `${plan.focus} · about ${plan.minutes} minutes`)),
      h("div", { class: "name-line" }, "Name: ____________________"),
    ),
    h("p", {}, plan.description),
    h(
      "div",
      { class: "sheet-safety" },
      h("strong", {}, "Safety: "),
      SAFETY_TIPS.join(" "),
      adult ? " Moves marked 👀 need an adult watching." : "",
      plan.adultNote ? h("div", {}, h("strong", {}, "Grown-ups: "), plan.adultNote) : null,
    ),
    h("p", { class: "equip" }, h("strong", {}, "Equipment: "), plan.equipment.join(", ") || "Bodyweight"),
    h(
      "div",
      { class: "warm" },
      h("p", {}, h("strong", {}, "Warm-up: "), plan.warmup.map((w) => `${w.name} (${formatSeconds(w.seconds)})`).join(" · ")),
      h("p", {}, h("strong", {}, "Cool-down: "), plan.cooldown.map((w) => `${w.name} (${formatSeconds(w.seconds)})`).join(" · ")),
    ),
    h("h2", {}, "Exercises"),
    h(
      "div",
      { class: "sheet-exercises" },
      plan.items.map((item, i) => {
        const ex = exercises[item.exerciseId];
        return h(
          "section",
          { class: "sheet-ex" },
          h("div", { class: "sheet-fig", html: illustration(ex.illustration, { title: ex.name, exerciseId: ex.id, mono: true }) }),
          h(
            "div",
            {},
            h("h3", {}, `${i + 1}. ${ex.name}${ex.adultWatch ? " 👀" : ""}${item.optional ? " (bonus)" : ""}`),
            h("div", { class: "sheet-target" }, `${formatTarget(item)}${ex.perSide ? " each side" : ""}${item.restSeconds ? ` · rest ${formatSeconds(item.restSeconds)}` : ""}`),
            item.note ? h("div", { class: "note" }, item.note) : null,
            h("ul", { class: "sheet-cues" }, ex.cues.map((c) => h("li", {}, c))),
            h("div", { class: "var" }, h("strong", {}, "Easier: "), `${ex.easier.name} — ${ex.easier.how}`),
            h("div", { class: "var" }, h("strong", {}, "Harder: "), `${ex.harder.name} — ${ex.harder.how}`),
          ),
        );
      }),
    ),
    h(
      "section",
      { class: "tracker" },
      h(
        "header",
        { class: "sheet-head" },
        h("div", {}, h("h1", {}, `${plan.emoji} ${plan.name} — 4-week tracker`)),
        h("div", { class: "name-line" }, "Name: ____________________"),
      ),
      h("p", { class: "hint" }, "After practice: write the date, tick each move you finished, tick Check-in if you thought about a cue, and circle how it felt: E = easy, J = just right, H = hard."),
      h(
        "table",
        {},
        h(
          "thead",
          {},
          h("tr", {}, h("th", {}, ""), h("th", {}, "Date"), plan.items.map((item, i) => h("th", { class: "ex-col" }, `${i + 1}. ${exercises[item.exerciseId].name.replace(/\s*\(.*\)$/, "")}`)), h("th", {}, "Check-in"), h("th", {}, "Felt")),
        ),
        h("tbody", {}, rows),
      ),
    ),
  );
}

export async function renderPrint(planId) {
  const meta = await api("/api/meta");
  const ids = planId === "all" ? (await api("/api/plans")).map((p) => p.id) : [planId];
  const plans = await Promise.all(ids.map((id) => api(`/api/plans/${id}`)));
  document.body.classList.add("printing");
  mount(
    topbar(
      h("button", { class: "ghost small", onclick: () => history.back() }, "← Back"),
      h("div", { class: "spacer" }),
      h("span", { class: "muted tiny" }, "Prints on A4 — black & white is fine."),
      h("button", { onclick: () => window.print() }, "🖨 Print"),
    ),
    h("div", { class: "print-area" }, plans.map(({ plan, exercises }) => planSheet(plan, exercises, Math.min(3, meta.weeklyGoal || 2)))),
  );
}
