import { artwork } from "./figure-art.js";
import { clubPose, movement } from "./figure-poses.js";

export { FOOTPRINT } from "./figure-art.js";
export { coachingCue, ILLUSTRATION_KEYS } from "./figure-poses.js";

const NS = "http://www.w3.org/2000/svg";
const fallbackBox = [-75, -60, 150, 120];
const escape = (text) => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const flip = ({ box, mirror }) => mirror ? `translate(${2 * box[0] + box[2]} 0) scale(-1 1)` : "";
const attributes = (view) => `class="illustration" viewBox="${view.join(" ")}" role="img" stroke-linejoin="round" stroke-linecap="round"`;

const poseSvg = (art, pose) => art.frame(pose).map(({ name, transform, svg }) =>
  `<g data-part="${name}" transform="${transform}">${svg}</g>`).join("");

export function athletePreview(athlete) {
  const art = artwork(athlete);
  const box = [-84, -268, 168, 280];
  return `<svg xmlns="${NS}" ${attributes(box)}>${art.ground(box)}${poseSvg(art, clubPose())}</svg>`;
}

/** A self-contained strip of key poses. No CSS or animation needed to read or print it. */
export function illustration(key, { title, exerciseId, version = "normal", side, mono = false, athlete = 0, hold = false } = {}) {
  const move = movement(key, exerciseId, version, side);
  const art = artwork(athlete, mono);
  const label = title ? `<title>${escape(title)}</title>` : "";
  if (!move) return `<svg xmlns="${NS}" ${attributes(fallbackBox)}>${label}${art.unavailable}</svg>`;

  const { box } = move;
  const stills = hold ? move.stills.slice(-1) : move.stills;
  const [left, top, w, h] = box;
  // Stack long, low poses on narrow A4 cards instead of shrinking them.
  const vertical = stills.length === 2 && w > h * (mono ? 1.1 : 1.95);
  const columns = vertical ? 1 : mono ? 2 : stills.length;
  const gap = 36;
  const width = (w + gap) * columns - gap;
  const height = (h + gap) * Math.ceil(stills.length / columns) - gap;
  const panels = stills.map((time, i) => {
    const wrap = columns === 2 && i === 2;
    const x = wrap ? (w + gap) / 2 : (w + gap) * (i % columns);
    const y = (h + gap) * Math.floor(i / columns);
    const arrowX = wrap ? width * 0.65 : vertical ? w / 2 : x - gap / 2;
    const arrowY = y ? y - gap / 2 : h / 2;
    const angle = wrap ? 120 : vertical ? 90 : 0;
    const arrow = i ? `<g transform="translate(${arrowX} ${arrowY}) rotate(${angle})">${art.arrow}</g>` : "";
    const pose = poseSvg(art, move.frame(time));
    return `${arrow}<g transform="translate(${x - left} ${y - top}) ${flip(move)}">${art.ground(box)}${pose}</g>`;
  });
  return `<svg xmlns="${NS}" ${attributes([0, 0, width, height])}>${label}${panels.join("")}</svg>`;
}

function svgNode(tag, parent) {
  const node = document.createElementNS(NS, tag);
  if (parent) parent.append(node);
  return node;
}

// Keep the detailed paths (hair, shoes, kit, etc.) in the DOM across frames.
// Only transforms and the occasional flexible shape, e.g. a rope, change.
function scene(parent, art) {
  const group = svgNode("g", parent);
  const sprites = [];
  let alpha = 1;
  return (pose, opacity = 1) => {
    if (alpha !== opacity) {
      alpha = opacity;
      group.setAttribute("opacity", opacity);
    }
    if (!pose) return;
    const parts = art.frame(pose);
    parts.forEach((part, i) => {
      const previous = sprites[i];
      const node = previous?.node || svgNode("g", group);
      if (previous?.name !== part.name) node.setAttribute("data-part", part.name);
      if (previous?.transform !== part.transform) node.setAttribute("transform", part.transform);
      if (previous?.svg !== part.svg) node.innerHTML = part.svg;
      part.node = node;
      sprites[i] = part;
    });
    while (sprites.length > parts.length) sprites.pop().node.remove();
  };
}

/** Owns only the demonstration's clock. No workout state, timers or controls. */
export function demonstration(ex, { version = "normal", side, athlete = 0 } = {}) {
  const move = movement(ex.illustration, ex.id, version, side);
  const art = artwork(athlete);
  const element = svgNode("svg");
  element.setAttribute("viewBox", (move?.box || fallbackBox).join(" "));
  element.setAttribute("class", "illustration");
  element.setAttribute("role", "img");
  element.setAttribute("stroke-linejoin", "round");
  element.setAttribute("stroke-linecap", "round");
  svgNode("title", element).textContent = ex.name || "";
  if (!move) {
    svgNode("g", element).innerHTML = art.unavailable;
    const noop = () => {};
    return { element, pause: noop, play: noop, replay: noop, setSlow: noop, destroy: noop };
  }
  const stage = svgNode("g", element);
  stage.setAttribute("transform", flip(move));
  svgNode("g", stage).innerHTML = art.ground(move.box);
  const draw = scene(stage, art);
  let nextStation;
  let elapsed = 0;
  let speed = 1;
  let playing = true;
  let visible = true;
  let destroyed = false;
  let last = null;
  let pending = null;

  function paint() {
    const pose = move.frame(elapsed);
    draw(pose, 1 - (pose.dissolve || 0));
    if (pose.next) nextStation ??= scene(stage, art);
    nextStation?.(pose.next, pose.dissolve || 0);
  }

  function tick(now) {
    pending = null;
    if (destroyed || !playing || !visible) return;
    if (element.isConnected === false || document.hidden) {
      last = null;
    } else {
      if (last !== null) {
        elapsed = (elapsed + (now - last) * speed / 1000) % move.duration;
        paint();
      }
      last = now;
    }
    schedule();
  }

  function schedule() {
    if (destroyed || !playing || !visible) {
      if (pending !== null) cancelAnimationFrame(pending);
      pending = last = null;
    } else if (pending === null) {
      pending = requestAnimationFrame(tick);
    }
  }

  const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  });
  observer?.observe(element);
  paint();
  schedule();
  return {
    element,
    pause() { playing = false; schedule(); },
    play() { playing = true; schedule(); },
    replay() {
      if (destroyed) return;
      last = null;
      elapsed = 0;
      playing = true;
      paint();
      schedule();
    },
    setSlow(value) { speed = value ? 0.5 : 1; },
    destroy() {
      destroyed = true;
      observer?.disconnect();
      schedule();
    },
  };
}
