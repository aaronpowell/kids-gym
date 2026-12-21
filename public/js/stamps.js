import { brand, icon } from "./club.js";
import { FOOTPRINT } from "./figures.js";
import { h, levelText, mount, topbar, xpBar } from "./util.js";

const motifs = {
  "quiet-feet": `<g transform="translate(41 30) rotate(-17 19 30) scale(1.65)">${FOOTPRINT}</g>
    <path d="m34 72-7 4m8 6-5 6m54-48 6-5m-3 14 8-2"/>`,
  "strong-line": `<path d="M31 81 89 39M29 68l49-35M43 88l49-35"/>
    <circle cx="40" cy="74" r="7"/><circle cx="80" cy="46" r="7"/>`,
  "smooth-strokes": `<path d="m40 70 42-42m-32 32 9 9-20 16-12-12 16-20 7 7Z"/>
    <path d="M54 82q8-10 16-3t18-2m-27 14q5-5 11-2"/>`,
  "pedal-circles": `<circle cx="60" cy="60" r="27"/><circle cx="60" cy="60" r="6"/>
    <path d="m43 39 34 42M33 39h20m14 42h20"/>`,
  "steady-balance": `<path d="M28 61h64M60 63 45 83h30ZM38 48l22-10 22 10"/>
    <circle cx="60" cy="37" r="6"/>`,
  "smooth-control": `<path d="M29 64c10-42 21-42 31 0s20 34 31-7M30 80c7-1 11-7 14-17m32-6c2-9 8-16 12-17"/>`,
};

export function stamp(award) {
  const motif = motifs[award.id] ?? `<path d="m60 29 9 20 23 3-17 15 4 23-19-11-19 11 4-23-17-15 23-3Z"/>`;
  return h("span", { class: "stamp", "data-motif": award.id, "aria-hidden": "true",
    html: `<svg viewBox="0 0 120 120" fill="none" stroke-linejoin="round">
      <circle cx="60" cy="60" r="57" fill="var(--cp-ink)" stroke="var(--thread)" stroke-width="5"/>
      <circle cx="60" cy="60" r="56" stroke="var(--cp-ink)" stroke-width="5" stroke-dasharray="1 2.5" opacity=".35"/>
      <circle cx="60" cy="60" r="50" stroke="var(--thread)" stroke-width="2" stroke-dasharray="5 3"/>
      <circle cx="60" cy="60" r="44" fill="var(--cloth)" stroke="var(--cp-surface)" stroke-width="2"/>
      <path d="M33 29 86 91M25 38l51 60M22 51l43 51M55 18l43 51M43 22l51 60" stroke="var(--cp-surface)" stroke-width="6" opacity=".12"/>
      <g stroke="currentColor" stroke-width="5" stroke-linecap="round">${motif}</g>
      <path d="m60 95 2.5 5 5.5 1-4 4 1 5-5-2.5-5 2.5 1-5-4-4 5.5-1Z" fill="var(--cp-sun)"/>
    </svg>` });
}

export function weekText({ thisWeek, goal }) {
  if (!thisWeek) return "Ready for a new week of practice?";
  const days = `${thisWeek} practice day${thisWeek === 1 ? "" : "s"} this week`;
  return `${days} · ${thisWeek >= goal ? "Goal reached!" : `Goal: ${goal}`}`;
}

function patchRow(patches) {
  return h("ul", { class: "patches" }, patches.map((patch) =>
    h("li", {}, stamp(patch), patch.name)));
}

function badgeList(badges) {
  return h("ul", { class: "earned" }, badges.map((badge) =>
    h("li", {}, h("span", { "aria-hidden": "true" }, badge.emoji),
      h("div", {}, h("strong", {}, badge.name), h("p", {}, badge.description)))));
}

export function collection(patches, badges) {
  if (!patches.length && !badges.length) return null;
  return h("section", { class: "collection" },
    patches.length ? [h("h2", {}, "My skill patches"), patchRow(patches)] : null,
    badges.length ? h("details", {}, h("summary", {}, "My badges"), badgeList(badges)) : null,
  );
}

export function renderFinish(result, back) {
  const { finished, xpEarned, level, levelUp, breakdown, streak, newBadges, patches } = result;
  const [first, ...others] = patches;
  mount(
    topbar(brand()),
    h("section", { class: "coach finish" },
      h("p", { class: "finish-status" }, icon("check"), finished ? "Mission complete" : "Partial practice saved"),
      first ? [
        h("div", { class: "stamp-in" }, stamp(first)),
        h("h1", {}, first.name),
        h("p", { class: "skill" }, first.description),
        others.length ? patchRow(others) : null,
      ] : [h("h1", {}, "You made a start"), h("p", {}, "It's OK to stop. Your practice is in your history.")],
      h("p", {}, weekText(streak)),
      back,
      xpEarned ? h("div", { class: "points" },
        h("p", {}, h("strong", {}, `+${xpEarned} XP`), ` · ${levelUp ? "New level! " : ""}Level ${level.level} · ${level.name}`),
        xpBar(level),
        h("p", {}, levelText(level)),
        h("details", {}, h("summary", {}, "Where my XP came from"),
          h("ul", {}, breakdown.map(({ label, xp }) => h("li", {}, label, h("strong", {}, `+${xp} XP`))))),
      ) : null,
      newBadges.length ? h("div", { class: "card" }, h("h2", {}, "New badges"), badgeList(newBadges)) : null,
    ),
  );
}
