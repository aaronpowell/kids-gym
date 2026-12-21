import { athleteFor, icon } from "./club.js";
import { coachingCue, demonstration, illustration } from "./figures.js";
import { h } from "./util.js";

/** Playback owns only the illustration. It never reads or changes the exercise clock. */
export function demoView(ex, kid, version, side, playback, { controls = false, paused = false } = {}) {
  const options = { version, side, athlete: athleteFor(kid) };
  // Learn shows the setup and release. During a hold, don't cue an early release on every loop.
  const hold = !controls && (["side-plank", "balance", "plank-high"].includes(ex.illustration)
    || (ex.illustration === "plank" && version !== "harder"));
  const viewport = h("div", { class: "athlete-view", "data-kit": options.athlete.kit });
  const buttons = h("div", { class: "playback", role: "group", "aria-label": "Demonstration" });
  const element = h("div", { class: "demo pitch" }, viewport, controls ? buttons : null,
    h("p", { class: "cue" }, icon("flag"), coachingCue(ex, version)));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let movie;
  let playing = !paused;

  const button = (label, glyph, onclick, pressed) =>
    h("button", { onclick, "aria-pressed": pressed === undefined ? null : String(pressed) }, icon(glyph), label);

  function toolbar() {
    if (!controls) return;
    const running = movie && playing;
    const toggle = button(running ? "Pause" : "Play", running ? "pause" : "play", () => {
      if (!movie) show(false);
      else {
        playing = !playing;
        if (playing) movie.play();
        else movie.pause();
        toolbar();
      }
    });
    const replay = button("Replay", "replay", () => {
      if (!movie) show(false);
      movie.replay();
      playing = true;
      toolbar();
    });
    const slow = button("Slow", "time", () => {
      playback.slow = !playback.slow;
      movie?.setSlow(playback.slow);
      toolbar();
    }, playback.slow);
    const still = button("Stills", "still", () => show(Boolean(movie)), !movie);
    const active = [...buttons.children].indexOf(document.activeElement);
    buttons.replaceChildren(toggle, replay, slow, still);
    buttons.children[active]?.focus({ preventScroll: true });
  }

  function show(still) {
    movie?.destroy();
    playback.still = still;
    if (still || hold) {
      movie = null;
      viewport.innerHTML = illustration(ex.illustration, { ...options, title: ex.name, exerciseId: ex.id, hold });
    } else {
      movie = demonstration(ex, options);
      viewport.replaceChildren(movie.element);
      movie.setSlow(playback.slow);
      playing = !paused;
      if (paused) movie.pause();
    }
    toolbar();
  }

  const preferStills = () => show(reduced.matches);
  reduced.addEventListener("change", preferStills);
  show(reduced.matches || Boolean(playback.still));
  return {
    element,
    destroy() {
      movie?.destroy();
      reduced.removeEventListener("change", preferStills);
    },
  };
}
