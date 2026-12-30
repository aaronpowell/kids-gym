// Small shared helpers: DOM builder, API client, formatting.

/** Builds DOM nodes. Strings are always inserted as text (never HTML). */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === "class") el.className = value;
    else if (key === "style" && typeof value === "object") {
      for (const [prop, v] of Object.entries(value)) {
        if (prop.startsWith("--")) el.style.setProperty(prop, v);
        else el.style[prop] = v;
      }
    }
    else if (key === "html") el.innerHTML = value; // only used for our own generated SVG
    else if (key in el && typeof value !== "string") el[key] = value;
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function mount(...children) {
  const root = document.getElementById("app");
  root.replaceChildren();
  append(root, children);
  window.scrollTo(0, 0);
}

export function topbar(...items) {
  return h("header", { class: "topbar" }, ...items);
}

export function backButton(href, label = "← Back") {
  return h("a", { class: "btn ghost small", href }, label);
}

export function toast(message) {
  const el = h("div", { class: "toast", role: "status" }, message);
  document.body.append(el);
  setTimeout(() => el.remove(), 2500);
}

const PIN_KEY = "kids-gym.parent-pin";
export const parentPin = {
  get: () => sessionStorage.getItem(PIN_KEY),
  set: (pin) => sessionStorage.setItem(PIN_KEY, pin),
  clear: () => sessionStorage.removeItem(PIN_KEY),
};

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function api(path, { method = "GET", body, parent = false } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (parent) headers["x-parent-pin"] = parentPin.get() || "";
  const res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new ApiError(res.status, data.error || `Request failed (${res.status})`);
  return data;
}

export function formatTarget(item) {
  const sets = item.sets > 1 ? `${item.sets} × ` : "";
  return item.mode === "time" ? `${sets}${formatSeconds(item.seconds)}` : `${sets}${item.reps} reps`;
}

export function formatSeconds(total) {
  if (total < 60) return `${total} sec`;
  const m = Math.floor(total / 60);
  const s = total % 60;
  return s ? `${m} min ${s} sec` : `${m} min`;
}

export function clock(total) {
  const m = Math.floor(total / 60);
  const s = Math.max(0, total % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function xpBar(level) {
  const bar = h("div", { class: "xpbar", role: "progressbar", "aria-label": "Level progress", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(level.progress * 100) }, h("span"));
  bar.firstChild.style.setProperty("--p", String(level.progress));
  return bar;
}

export function levelText(level) {
  return level.nextLevel
    ? `${level.xpForNext - level.xpIntoLevel} XP to Level ${level.nextLevel.level}`
    : "Top level reached — legend!";
}

export const SAFETY_TIPS = [
  "Always warm up first.",
  "Stop if anything hurts and tell an adult.",
  "Drink some water before and after.",
  "Good form beats going fast or heavy.",
];

export function screenWakeLock(wakeLock) {
  let current;

  async function release(lock) {
    if (!lock || lock.released) return;
    try {
      await lock.release();
    } catch (err) {
      console.warn("Could not release the screen wake lock.", err);
    }
  }

  return async function keepAwake(active) {
    if (!wakeLock?.request) return;
    if (!active) {
      const lock = current?.lock;
      current = null;
      return release(lock);
    }
    if (current && !current.lock?.released) return;

    // A pause or navigation can precede the browser's answer. Never let an
    // old request replace the lock acquired by a subsequent resume.
    const request = {};
    current = request;
    try {
      request.lock = await wakeLock.request("screen");
    } catch (err) {
      if (current === request) current = null;
      console.warn("Could not keep the screen awake.", err);
      return;
    }
    if (current !== request) await release(request.lock);
  };
}

let audioCtx;

// Mobile browsers need the start/resume gesture, not a later timer callback.
export async function enableAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio || audioCtx?.state === "running") return;
  try {
    if (!audioCtx || audioCtx.state === "closed") audioCtx = new Audio();
    if (audioCtx.state !== "running") await audioCtx.resume();
  } catch (err) {
    console.warn("Could not enable workout sounds.", err);
  }
}

/** Short friendly beep (no audio files needed). */
export function beep(freq = 880, ms = 180) {
  // Never queue missed notes to play when a suspended context resumes.
  if (audioCtx?.state !== "running") return;
  try {
    const start = audioCtx.currentTime;
    const end = start + ms / 1000;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.18, start + 0.008);
    gain.gain.setValueAtTime(0.18, start + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(start);
    osc.stop(end);
  } catch (err) {
    console.warn("Could not play a workout sound.", err);
  }
}
