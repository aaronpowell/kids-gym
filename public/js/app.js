import { illustration } from "./figures.js";
import { SAFETY_TIPS, api, backButton, formatTarget, h, levelText, mount, topbar, xpBar } from "./util.js";
import { renderWorkout } from "./workout.js";
import { renderParent } from "./parent.js";
import { renderPrint } from "./print.js";

const routes = [
  [/^#?\/?$/, () => renderPicker()],
  [/^#\/kid\/(\d+)$/, (id) => renderKidHome(Number(id))],
  [/^#\/kid\/(\d+)\/plan\/([a-z0-9-]+)$/, (id, plan) => renderPlanIntro(Number(id), plan)],
  [/^#\/kid\/(\d+)\/workout\/([a-z0-9-]+)$/, (id, plan) => renderWorkout(Number(id), plan)],
  [/^#\/print\/([a-z0-9-]+|all)$/, (plan) => renderPrint(plan)],
  [/^#\/parent(?:\/([a-z]+))?(?:\/(.+))?$/, (tab, arg) => renderParent(tab || "kids", arg)],
];

async function route() {
  document.body.classList.remove("printing");
  const hash = location.hash || "#/";
  for (const [re, handler] of routes) {
    const match = hash.match(re);
    if (match) {
      try {
        await handler(...match.slice(1));
      } catch (err) {
        console.error(err);
        mount(topbar(backButton("#/", "← Home")), h("div", { class: "card" }, h("h2", {}, "Oops!"), h("p", { class: "error" }, err.message)));
      }
      return;
    }
  }
  location.hash = "#/";
}

window.addEventListener("hashchange", route);
route();

async function renderPicker() {
  const kids = await api("/api/kids");
  mount(
    topbar(h("div", { class: "title" }, "💪 Kids Gym"), h("div", { class: "spacer" }), h("a", { class: "btn ghost small", href: "#/parent" }, "🔒 Parents")),
    h("h1", {}, "Who's working out today?"),
    kids.length
      ? h(
          "div",
          { class: "grid kids" },
          kids.map((kid) =>
            h(
              "button",
              { class: "card kid-card", onclick: () => (location.hash = `#/kid/${kid.id}`) },
              h("span", { class: "avatar", "aria-hidden": "true" }, kid.avatar),
              h("span", { class: "name" }, kid.name),
              h("span", { class: "pill" }, `Level ${kid.progress.level.level} · ${kid.progress.level.name}`),
              kid.progress.streak.current > 0 ? h("span", { class: "muted" }, `🔥 ${kid.progress.streak.current} week streak`) : null,
            ),
          ),
        )
      : h("div", { class: "card" }, h("p", {}, "No athletes yet! Ask a parent to add you in the Parents area.")),
  );
}

async function renderKidHome(kidId) {
  const [progress, plans] = await Promise.all([api(`/api/kids/${kidId}/progress`), api("/api/plans")]);
  const { kid, level, streak, badges, recent } = progress;
  const earned = badges.filter((b) => b.earnedAt);
  mount(
    topbar(backButton("#/", "← Switch athlete"), h("div", { class: "spacer" })),
    h(
      "section",
      { class: "card hero" },
      h("span", { class: "avatar", "aria-hidden": "true" }, kid.avatar),
      h(
        "div",
        { class: "info" },
        h("h1", {}, `Hi ${kid.name}!`),
        h("div", { class: "pill" }, `Level ${level.level} · ${level.name}`),
        xpBar(level),
        h("div", { class: "muted" }, `${level.xp} XP · ${levelText(level)}`),
        h(
          "div",
          { class: "stats" },
          h("div", { class: "stat" }, h("b", {}, `${streak.thisWeek}/${streak.goal}`), "workouts this week"),
          h("div", { class: "stat" }, h("b", {}, `🔥 ${streak.current}`), streak.current === 1 ? "week streak" : "weeks streak"),
          h("div", { class: "stat" }, h("b", {}, `🏅 ${earned.length}`), "badges"),
        ),
      ),
    ),
    h(
      "section",
      { class: "section" },
      h("h2", {}, "Pick a workout"),
      h(
        "div",
        { class: "grid plans" },
        plans.map((plan) =>
          h(
            "button",
            { class: "card plan-card", style: { "--plan": plan.color }, onclick: () => (location.hash = `#/kid/${kid.id}/plan/${plan.id}`) },
            h("span", { class: "emoji", "aria-hidden": "true" }, plan.emoji),
            h("span", { class: "name" }, plan.name),
            h("span", { class: "muted" }, plan.focus),
            h("span", { class: "pill" }, `⏱ about ${plan.minutes} min`),
          ),
        ),
      ),
    ),
    h(
      "section",
      { class: "section card" },
      h("h2", {}, "Badges"),
      h(
        "div",
        { class: "badges" },
        badges.map((b) =>
          h(
            "div",
            { class: `badge${b.earnedAt ? "" : " locked"}`, title: b.description },
            h("span", { class: "icon", "aria-hidden": "true" }, b.emoji),
            h("span", { class: "bname" }, b.name),
            h("div", { class: "tiny muted" }, b.description),
          ),
        ),
      ),
    ),
    recent.length
      ? h(
          "section",
          { class: "section card" },
          h("h2", {}, "Recent workouts"),
          h(
            "table",
            { class: "data" },
            h("thead", {}, h("tr", {}, h("th", {}, "Day"), h("th", {}, "Workout"), h("th", {}, "Good form"), h("th", {}, "XP"))),
            h(
              "tbody",
              {},
              recent.map((s) =>
                h(
                  "tr",
                  {},
                  h("td", {}, new Date(s.completedAt).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })),
                  h("td", {}, s.planName),
                  h("td", {}, `⭐ ${s.goodFormCount}/${s.exercisesCompleted}`),
                  h("td", {}, `+${s.xp}`),
                ),
              ),
            ),
          ),
        )
      : null,
  );
}

async function renderPlanIntro(kidId, planId) {
  const { plan, exercises } = await api(`/api/plans/${planId}`);
  const needsAdult = plan.items.some((i) => exercises[i.exerciseId].adultWatch);
  mount(
    topbar(backButton(`#/kid/${kidId}`), h("div", { class: "spacer" }), h("a", { class: "btn secondary small", href: `#/print/${plan.id}` }, "🖨 Print")),
    h(
      "section",
      { class: "card", style: { borderTop: `10px solid ${plan.color}` } },
      h("h1", {}, `${plan.emoji} ${plan.name}`),
      h("p", { class: "muted" }, plan.focus),
      h("p", {}, plan.description),
      h("div", { class: "row", style: { justifyContent: "flex-start" } }, h("span", { class: "pill" }, `⏱ about ${plan.minutes} min`), plan.equipment.map((e) => h("span", { class: "pill good" }, e))),
    ),
    h(
      "section",
      { class: "section safety" },
      h("strong", {}, "⚠️ Safety first"),
      h("ul", {}, SAFETY_TIPS.map((t) => h("li", {}, t)), needsAdult ? h("li", {}, h("strong", {}, "Some moves need an adult watching, especially the first few times.")) : null),
      plan.adultNote ? h("p", { style: { margin: "8px 0 0" } }, h("strong", {}, "Grown-ups: "), plan.adultNote) : null,
    ),
    h(
      "section",
      { class: "section card" },
      h("h2", {}, "What you'll do"),
      h("p", { class: "muted" }, `Warm-up: ${plan.warmup.map((w) => w.name).join(", ")}`),
      h(
        "ul",
        { class: "ex-list" },
        plan.items.map((item) => {
          const ex = exercises[item.exerciseId];
          return h(
            "li",
            {},
            h("div", { class: "thumb", html: illustration(ex.illustration, { title: ex.name }) }),
            h(
              "div",
              {},
              h("strong", {}, ex.name),
              item.optional ? h("span", { class: "pill warn", style: { marginLeft: "8px" } }, "Bonus") : null,
              h("div", { class: "muted" }, `${formatTarget(item)}${ex.perSide ? " each side" : ""}`),
              ex.adultWatch ? h("div", { class: "tiny", style: { color: "#b91c1c", fontWeight: 700 } }, "👀 Adult watching") : null,
            ),
          );
        }),
      ),
      h("p", { class: "muted", style: { marginTop: "12px" } }, `Cool-down: ${plan.cooldown.map((w) => w.name).join(", ")}`),
    ),
    h("div", { class: "section" }, h("button", { class: "big wide good", onclick: () => (location.hash = `#/kid/${kidId}/workout/${plan.id}`) }, "Let's go! ▶")),
  );
}
