import presets from "../athlete-presets.json" with { type: "json" };
import { clubPortrait, defaultAthlete } from "./figure-art.js";
import { h, topbar } from "./util.js";

const icons = {
  back: "M20 12H4m7-7-7 7 7 7",
  next: "M4 12h16m-7-7 7 7-7 7",
  chevron: "m9 5 7 7-7 7",
  check: "m4 12 5 5L20 6",
  time: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2",
  play: "M6 4v16l13-8Z",
  replay: "M4 10a8 8 0 1 1 1 7M4 4v6h6",
  pause: "M6 5h3v14H6zm9 0h3v14h-3z",
  stop: "M5 5h14v14H5z",
  swap: "M3 8h17l-5-5M21 16H4l5 5",
  close: "M5 5l14 14M5 19 19 5",
  lock: "M5 10h14v11H5zm2 0V8a5 5 0 0 1 10 0v2m-5 5v2",
  adult: "M3 21v-3a5 5 0 0 1 10 0v3M8 3a3.5 3.5 0 1 1 0 7 3.5 3.5 0 1 1 0-7m10 6a2.5 2.5 0 1 1 0 5 2.5 2.5 0 1 1 0-5m-3 12v-1a3 3 0 0 1 6 0v1",
  safety: "M12 2 3.5 5v6c0 5 4.5 9 8.5 11 4-2 8.5-6 8.5-11V5Zm-4 9 3 3 5-5",
  kit: "M8 3 2 6l2 6 3-1v10h10V11l3 1 2-6-6-3a4 4 0 0 1-8 0Z",
  print: "M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zm11-3h1",
  water: "M12 2C10 6 5 10 5 15a7 7 0 1 0 14 0c0-5-5-9-7-13ZM9 15q0 3 3 3",
  flag: "M5 21V4c5-5 9 4 15 0v10c-6 4-10-5-15 0",
  still: "M3 5h18v14H3zM12 5v14",
};

export function icon(name) {
  const fill = ["play", "pause", "stop"].includes(name) ? "currentColor" : "none";
  return h("span", { class: "glyph", "aria-hidden": "true",
    html: `<svg viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>` });
}

export function brand() {
  return h("span", { class: "wordmark" }, h("img", { src: "/icon.svg", alt: "" }), "Kids Gym");
}

export function clubBar(href, label, action) {
  return topbar(href ? h("a", { href, class: "bar-link" }, icon("back"), label) : brand(),
    h("span", { class: "spacer" }), href && action ? [h("img", { class: "crest", src: "/icon.svg", alt: "Kids Gym" }), h("span", { class: "spacer" })] : null,
    action || brand());
}

export function athleteFor(kid) {
  const base = defaultAthlete(kid.id - 1);
  return { ...base, ...kid.appearance, kit: kid.kit ?? base.kit };
}

export function kitProps(kid) {
  const { kit } = athleteFor(kid);
  const { colour, shadow, light } = presets.kit[kit];
  return { "data-kit": kit, style: { "--kit": colour, "--kit-shadow": shadow, "--kit-light": light } };
}

const missionArt = {
  "gym-basics": `<path d="M44 25V7l22 6-22 6" fill="var(--cp-sun)"/>
    <path fill="var(--cp-mint)" d="M5 63 30 29l13 17 10-13 21 30Z"/>
    <path fill="white" d="m19 44 11-15 11 15-8 3-6-7Z"/>`,
  "row-and-core": `<path fill="var(--cp-sun)" d="m21 39 32-29 8 8-31 28-3 10L9 64l-4-5 9-17Z"/>
    <path fill="white" d="M5 57q8-9 17 0t17 0 17 0 17 0v10H5Z"/>
    <path d="M5 66q8-9 17 0t17 0 17 0 17 0" fill="none"/>`,
  "bike-and-balance": `<g fill="white"><circle cx="18" cy="51" r="14"/><circle cx="62" cy="51" r="14"/></g>
    <path d="m18 51 12-22h24L39 51H18m21 0L26 21m-7 0h13m30 30L51 16h12" fill="none" stroke-width="5"/>
    <circle cx="39" cy="51" r="5" fill="var(--cp-sun)"/>`,
  "light-weights-form": `<g transform="rotate(-35 40 40)">
    <path fill="white" d="M3 35h74v10H3Z"/>
    <rect x="10" y="18" width="14" height="44" rx="4" fill="var(--cp-blue)"/>
    <rect x="56" y="18" width="14" height="44" rx="4" fill="var(--cp-blue)"/>
    <path d="M16 26v12m46-12v12" stroke="white"/></g>`,
  "kettlebell-skills": `<path fill="var(--cp-blue)" d="M18 36Q8 7 40 7t22 29H51q9-19-11-19T29 36Z"/>
    <path fill="var(--cp-blue)" d="M23 68a25 25 0 1 1 34 0Z"/>
    <path fill="var(--cp-sun)" d="m40 34 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1Z"/>`,
  "power-play": `<path fill="var(--cp-sun)" d="m39 8 21 1-15 24 17 1-39 40 9-29-15 1Z"/>
    <path d="m10 16 10 7m47 34-7-4M7 31l7 1m52-8 6-6" fill="none"/>`,
};

export function missionMark(planId) {
  return h("span", { class: "mission-mark", "aria-hidden": "true",
    html: `<svg viewBox="0 0 80 80" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">
      ${Object.hasOwn(missionArt, planId) ? missionArt[planId] : missionArt["gym-basics"]}</svg>` });
}

export function portrait(kid) {
  const athlete = athleteFor(kid);
  const { skin, shade, face } = clubPortrait(athlete);
  return h("span", { class: "portrait", "aria-hidden": "true", "data-kit": athlete.kit,
    html: `<svg viewBox="0 0 180 165" stroke-linecap="round" stroke-linejoin="round">
      <path fill="var(--kit)" d="M2 165q4-38 33-47l38-12h34l38 12q29 9 33 47Z"/>
      <path fill="var(--kit-shadow)" d="M23 165l10-24 12 10 3-3v17Zm134 0-10-24-12 10-3-3v17Zm-75 0L38 117l14-5 46 53Zm24 0-46-54 8-2 47 56Z"/>
      <path d="m17 130 26 14m-31-6 30 16m121-24-26 14m31-6-30 16" fill="none" stroke="white" stroke-width="4"/>
      <path fill="${skin}" d="M74 92h32v17l8 3-24 23-24-23 8-3Z"/>
      <path fill="${shade}" d="M74 103h32v7l-27 9-5-5Z"/>
      <path stroke="white" stroke-width="6" d="m64 109 26 24 26-24" fill="none"/>
      <path fill="white" d="M108 138l10-3 10 3v8q-1 6-10 10-9-4-10-10Z"/>
      <path fill="#173987" d="m118 138 2 5 5 .5-4 3 1 5-4-3-4 3 1-5-4-3 5-.5Z"/>
      <g transform="translate(90 74) rotate(-4) scale(1.77)">${face}</g>
    </svg>` });
}
