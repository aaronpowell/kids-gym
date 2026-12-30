import { customiseAthlete } from "./athlete-editor.js";
import { athleteFor, clubBar, icon, kitProps, missionMark, portrait } from "./club.js";
import { illustration } from "./figures.js";
import { collection, stamp, weekText } from "./stamps.js";
import { SAFETY_TIPS, api, backButton, enableAudio, formatTarget, h, levelText, mount, topbar, xpBar } from "./util.js";
import { renderWorkout } from "./workout.js";
import { savedWorkout } from "./workout-state.js";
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
  document.body.classList.toggle("club", !/^#\/(parent|print)(\/|$)/.test(hash));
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
    clubBar(null, null, h("a", { class: "bar-link", href: "#/parent" }, icon("lock"), "Parents")),
    h("section", { class: "lineup" },
      h("h1", {}, "Who's training ", h("em", {}, "today?")),
      kids.length ? [
        h("p", {}, "Pick your name to enter the clubhouse."),
        h("div", { class: "players" }, kids.map((kid) =>
          h("a", { class: "player", ...kitProps(kid), href: `#/kid/${kid.id}` },
            h("span", { class: "player-art" }, portrait(kid)),
            h("span", { class: "name-strip" }, kid.name, icon("next"))))),
      ] : h("p", {}, "Ask a grown-up to add your name in ", h("a", { href: "#/parent" }, "Parents"), "."),
    ),
  );
}

const equipment = (plan) => plan.equipment.join(" · ") || "Just you";
const hasBike = (plan) => plan.items.some(({ exerciseId }) => ["bike-easy", "bike-intervals"].includes(exerciseId));
const supervision = (plan, adultWatch) => adultWatch ? "Adult watching" : plan.adultNote || hasBike(plan) ? "Adult setup" : "Adult nearby";

function mission(kidId, plan) {
  const run = savedWorkout(kidId, plan.id);
  const retry = run?.phase === "save" || run?.phase === "done";
  const href = `#/kid/${kidId}/${retry ? "workout" : "plan"}/${plan.id}`;
  return h("a", { class: "mission", href },
    missionMark(plan.id),
    h("div", { class: "mission-copy" },
      h("h3", {}, plan.name),
      h("p", {}, plan.focus),
      h("p", { class: "mission-gear" }, equipment(plan)),
      h("div", { class: "mission-facts" },
        h("span", { class: "inline-label" }, icon("time"), `${plan.minutes} min`),
        h("span", { class: "inline-label" }, icon("adult"), supervision(plan, plan.adultWatch))),
      run ? h("strong", { class: "resume-label" }, retry ? "Retry save" : "Resume mission") : null,
    ),
    icon("chevron"),
  );
}

function progressHistory({ level, recent, streak }) {
  return h("details", { class: "personal" },
    h("summary", {}, "My progress"),
    h("p", {}, `Level ${level.level} · ${level.name} · ${level.xp} XP`),
    xpBar(level),
    h("p", {}, levelText(level)),
    streak.current ? h("p", {}, `${streak.current} week streak`) : null,
    h("h3", {}, "Recent practice"),
    h("ul", {}, recent.map((s) =>
      h("li", {}, h("span", {}, new Date(s.completedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })),
        h("span", {}, s.planName, s.finished ? null : " · Partial"), h("strong", {}, `+${s.xp} XP`)))),
  );
}

async function renderKidHome(kidId) {
  const [progress, plans] = await Promise.all([api(`/api/kids/${kidId}/progress`), api("/api/plans")]);
  const { kid, level, streak, badges, patches, recent } = progress;
  const earned = badges.filter((b) => b.earnedAt).sort((a, b) => b.earnedAt.localeCompare(a.earnedAt));
  const latest = patches[0] ?? earned[0];
  const returning = latest || recent.length || level.xp;
  const change = h("button", { class: "outline compact customise", onclick: () => customiseAthlete(kid, (updated) => {
    Object.assign(kid, updated);
    render();
    change.focus();
  }) }, icon("kit"), "Customise athlete");

  function render() {
    mount(
      clubBar("#/", "Athletes", change),
      h("section", { class: "clubhouse" },
        h("div", { class: "welcome" },
          h("div", { class: "team-photo", ...kitProps(kid) }, portrait(kid)),
          h("div", { class: "welcome-copy" },
            h("h1", {}, returning ? `Welcome back, ${kid.name}!` : `Hi, ${kid.name}!`),
            h("p", {}, returning ? weekText(streak) : "Pick a mission to practise at your pace.")),
          latest ? h("div", { class: "recent-stamp" }, stamp(latest),
            h("div", {}, patches.length ? "Latest patch" : "Latest badge", h("strong", {}, latest.name))) : null,
        ),
        h("h2", {}, "Your missions"),
        plans.length ? h("nav", { class: "missions", "aria-label": "Missions" }, plans.map((p) => mission(kidId, p)))
          : h("p", {}, "Ask an adult to add a plan in Parents."),
        collection(patches, earned),
        returning ? progressHistory(progress) : null,
      ),
    );
  }
  render();
}

async function renderPlanIntro(kidId, planId) {
  const [{ plan, exercises }, { kid }] = await Promise.all([api(`/api/plans/${planId}`), api(`/api/kids/${kidId}/progress`)]);
  const athlete = athleteFor(kid);
  const needsAdult = plan.items.some((i) => i.optional || exercises[i.exerciseId].adultWatch);
  const saved = savedWorkout(kidId, plan.id);
  const moveList = (name, moves) => moves.length
    ? h("p", { class: "prep-list" }, h("strong", {}, `${name}: `), moves.map((m) => m.name).join(", ")) : null;
  mount(
    clubBar(`#/kid/${kidId}`, "Clubhouse", h("a", { class: "bar-link", href: `#/print/${plan.id}` }, icon("print"), "Print")),
    h("section", { class: "brief" },
      h("div", { class: "mission-title" }, missionMark(plan.id),
        h("div", {}, h("h1", {}, plan.name), h("p", {}, plan.focus))),
      h("p", {}, plan.description),
      h("div", { class: "brief-facts" },
        h("span", { class: "inline-label" }, icon("time"), `About ${plan.minutes} min`),
        h("span", { class: "inline-label" }, icon("adult"), supervision(plan, needsAdult))),
      h("p", {}, h("strong", {}, "You'll need: "), equipment(plan)),
      h("div", { class: "safety-check" },
        h("h2", { class: "inline-label" }, icon("safety"), "Safety first"),
        h("ul", {}, SAFETY_TIPS.map((t) => h("li", {}, t))),
        needsAdult ? h("strong", {}, "Ask an adult to watch the marked moves.") : null,
        hasBike(plan) ? h("strong", {}, "Ask an adult to check your bike seat before you start.") : null,
        plan.adultNote ? h("p", {}, h("strong", {}, "Grown-ups: "), plan.adultNote) : null),
      h("a", { class: "btn primary", href: `#/kid/${kidId}/workout/${plan.id}`, onclick: enableAudio },
        icon("play"), saved ? "Resume mission" : "Start mission"),
      h("h2", {}, "Training plan"),
      moveList("Warm-up", plan.warmup),
      h("ol", { class: "move-list" }, plan.items.map((item) => {
        const ex = exercises[item.exerciseId];
        return h("li", {},
          h("div", { class: "move-poses", html: illustration(ex.illustration, { title: ex.name, exerciseId: ex.id, athlete }) }),
          h("div", {}, h("strong", {}, ex.name, item.optional ? " · Optional" : ""),
            h("p", {}, `${formatTarget(item)}${ex.perSide ? " each side" : ""}`),
            ex.adultWatch || item.optional ? h("span", { class: "inline-label" }, icon("adult"), "Adult watching") : null));
      })),
      moveList("Cool-down", plan.cooldown),
    ),
  );
}
