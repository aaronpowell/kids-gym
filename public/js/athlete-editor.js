import presets from "../athlete-presets.json" with { type: "json" };
import { athleteFor, icon } from "./club.js";
import { clubPortrait } from "./figure-art.js";
import { athletePreview } from "./figures.js";
import { api, h } from "./util.js";

const sections = [
  { title: "Face & hair", fields: { skinTone: "Skin tone", hairstyle: "Hairstyle", hairColour: "Hair colour", eyeColour: "Eye colour" } },
  { title: "Kit & extras", fields: { kit: "Jersey colour", shortsColour: "Shorts colour", glasses: "Glasses", headband: "Headband" } },
];

export function customiseAthlete(kid, onSave) {
  const draft = athleteFor(kid);
  const model = h("div", { class: "kit-model", "aria-hidden": "true" });
  const player = h("div", { class: "kit-player pitch" }, model, h("strong", {}, kid.name));
  const haircuts = [];
  const error = h("p", { class: "error", role: "alert" });
  const saveLabel = h("span", {}, "Save");
  const save = h("button", { class: "primary", onclick: saveChanges }, icon("check"), saveLabel);
  const tabs = sections.map(({ title }, i) => h("button", {
    "aria-pressed": String(i === 0), onclick: () => selectSection(i),
  }, title));
  const panels = sections.map(({ fields }, i) => h("div", { class: "kit-panel", hidden: i !== 0 },
    Object.entries(fields).map(([key, label]) => feature(key, label))));
  const choices = h("div", { class: "kit-fields" }, panels);

  function selectSection(index) {
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-pressed", String(i === index));
      panels[i].hidden = i !== index;
    });
    choices.scrollTop = 0;
  }

  function preview() {
    player.style.setProperty("--kit-light", presets.kit[draft.kit].light);
    model.innerHTML = athletePreview(draft);
    for (const { sample, hairstyle } of haircuts) {
      const { face } = clubPortrait({ ...draft, hairstyle });
      sample.innerHTML = `<svg viewBox="-42 -43 84 72" stroke-linecap="round" stroke-linejoin="round">${face}</svg>`;
    }
  }

  function feature(key, label) {
    const selected = h("span", { "aria-hidden": "true" }, presets[key][draft[key]].name);
    const options = Object.entries(presets[key]).map(([value, { name, colour }]) => {
      const sample = h("span", { class: "kit-sample", "aria-hidden": "true",
        style: colour ? { "--cp-swatch": colour } : null });
      if (key === "hairstyle") haircuts.push({ sample, hairstyle: value });
      else if (!colour) sample.textContent = name;
      const radio = h("input", {
        type: "radio", name: key, value, "aria-label": name, checked: value === draft[key],
        onchange() {
          draft[key] = value;
          selected.textContent = name;
          preview();
        },
      });
      return h("label", { class: "kit-option", title: name }, radio, sample, icon("check"));
    });
    return h("fieldset", { "data-feature": key }, h("legend", {}, label, selected),
      h("div", { class: "kit-options" }, options));
  }

  async function saveChanges() {
    error.textContent = "";
    saveLabel.textContent = "Saving...";
    const controls = dialog.querySelectorAll("button, input");
    for (const control of controls) control.disabled = true;
    let updated;
    try {
      updated = await api(`/api/kids/${kid.id}/appearance`, { method: "PUT", body: draft });
    } catch (err) {
      error.textContent = `Couldn't save. ${err.message} Try again.`;
      saveLabel.textContent = "Save";
      for (const control of controls) control.disabled = false;
      save.focus();
      return;
    }
    if (!dialog.isConnected) return;
    dialog.close();
    onSave(updated);
  }

  const close = () => dialog.close();
  const dialog = h("dialog", {
    class: "kit-dialog", "aria-labelledby": "kit-title",
    oncancel(event) { if (save.disabled) event.preventDefault(); },
    onclose: () => dialog.remove(),
  },
    h("div", { class: "kit-title" }, h("h2", { id: "kit-title" }, "Customise athlete"),
      h("button", { class: "secondary compact", "aria-label": "Close", onclick: close }, icon("close"))),
    player,
    h("div", { class: "kit-tabs", role: "group", "aria-label": "Athlete features" }, tabs),
    choices,
    h("div", { class: "kit-actions" }, error, h("button", { class: "secondary", onclick: close }, "Cancel"), save),
  );
  preview();
  document.getElementById("app").append(dialog);
  dialog.showModal();
}
