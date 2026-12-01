import { h, icon } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { agentButton } from "../../agent_ask.js";
import { PLACES } from "../../agent_places.js";
import { markStale } from "../../data.js";
import { confirmAction, openDialog } from "../../overlays.js";
import { button, emojiTile, iconButton, skeleton } from "../../widgets.js";
import { plural, titleOf } from "../../words.js";
import { readSecrets, readValue, saveRotation } from "./rotate_api.js";
import { createForm } from "./rotate_form.js";
import { listRemarks, nothingNotice, stepItems } from "./rotate_frame.js";
import { createList } from "./rotate_list.js";
import { doneView, reviewView } from "./rotate_review.js";
import { INIT_PATH, LOAD_PATH, PATH, VALIDATE_PATH, idOf, nameOf, wantedFrom } from "./rotate_words.js";
import { busyButton, loadProblem, showInList } from "./tools_kit.js";
import { kindOf } from "./words.js";

// The stylesheet comes with the view, on its first use, the way its script does. The view waits for it, so it is never drawn bare.
const STYLES = "/assets/app/styles/vault_rotate.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

const on = (value) => value === true || value === "on";
const sameSecret = (left, right) => left.source === right.source && left.login === right.login && left.account === right.account && left.secret === right.secret && left.values.map((row) => row.key).join("\n") === right.values.map((row) => row.key).join("\n");

// Replace a secret, at the side like a sheet: choose the secret from a list that puts the overdue ones first, enter the new values, check what
// saving does, save. It is built on a dialog and only drawn as a sheet, because a sheet closes on any click beside it and this one can hold a
// key the provider shows once: with something typed it asks before it closes, and it stays open over a change of page.
// A preset by the command's parameter names narrows the list with the command's own matching; one that fits a single secret arrives on it.
export function open({ activity, tools }, { preset = {} }) {
  // A vault file of the person's own choosing, and new values read from a file, are the command's own form's to take.
  if (preset.custom_path || preset.input_path) return tools.open(PATH, { plain: true, preset });
  const title = titleOf(state.nodes.get(PATH));
  const wanted = wantedFrom(preset);
  let narrowed = Object.values(wanted).some((values) => values.length > 0);
  let trial = on(preset.dry_run);
  let view = null;
  let step = "choose";
  let form = null;
  let change = null;
  const copied = new Set();

  const dirty = () => Boolean(form?.dirty());
  // Every way out of the view goes through this: with something typed it asks first, and `go` is where the person was headed.
  async function leave(go) {
    if (dirty() && !(await confirmAction({ title: "Leave without saving?", body: "The new values you entered are not saved, and closing empties them. If the provider shows a new key only once, keep it somewhere first.", confirm: "Discard them", tone: "danger" }))) return;
    dialog.close();
    go();
  }
  const dialog = openDialog({ label: title, size: "vault-rotate", holdsWork: dirty, canDismiss: () => (dirty() ? (leave(() => {}), false) : true) });
  const warnUnsaved = (event) => dirty() && event.preventDefault();
  window.addEventListener("beforeunload", warnUnsaved);
  dialog.closed.then(() => window.removeEventListener("beforeunload", warnUnsaved));

  const steps = h("ol", { class: "vault-rotate-steps" });
  const content = h("div", { class: "vault-rotate-content" });
  const foot = h("div", { class: "sheet-foot" });
  // What stands in the way, in a line of its own above the buttons: it can be a sentence or two, which a row of buttons has no room for.
  const trouble = h("p", { class: "vault-rotate-trouble", role: "alert", hidden: true }, icon("alert", 16), h("span"));
  const say = (text) => ((trouble.hidden = text === ""), (trouble.lastChild.textContent = text));
  const tally = h("span", { class: "vault-rotate-tally" });
  const body = h(
    "div",
    { class: "sheet-body" },
    h("header", { class: "tool-head" }, emojiTile(state.nodes.get(PATH).icon || "🔁", PATH, 56), h("div", {}, h("span", { class: "overline", text: "Vault" }), h("h1", { text: title }), h("p", { text: "Put a newly issued key or password in place of the old one, and record the day it was replaced." }))),
    steps,
    content,
  );
  const closer = iconButton("close", "Close", () => dialog.dismiss());
  closer.classList.add("sheet-close");
  dialog.body.append(closer, body, trouble, foot);

  const ask = agentButton(activity, { ...PLACES.vault, title, commands: [PATH], about: "Replaces values of one secret in a vault file with new ones the person enters, and records the day it was replaced and how often it should be.", ideas: ["Which of my secrets should I replace first, and why?"] });
  // The command's own form starts from the secret that is chosen here, by its names. Nothing typed here goes along.
  const options = button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with every option it has", onclick: () => tools.open(PATH, { plain: true, preset: form ? { ...preset, login_name: form.secret.login, secret_name: form.secret.secret, secrets_source: kindOf(form.secret.source) } : preset }) });
  const check = button({ label: "Check the change", glyph: "arrow", tone: "primary", title: "Shows what saving does before anything is written", onclick: showCheck });
  const list = createList({ onPick: pick });
  const fileOf = (secret) => view.files.find((file) => file.source === secret.source);
  const leaveFor = (path, given = {}) => leave(() => tools.open(path, { preset: given }));

  // A value as it is now, for the row that was asked to show or copy it. A file that changed since it was read is read again first.
  async function readPresent(key) {
    try {
      return await readValue(form.secret, fileOf(form.secret).version, key);
    } catch (error) {
      if (error.status !== 409 && error.status !== 404) throw error;
      throw new Error((await moved()) ? "The vault file changed after this view read it. It has been read again: try once more." : "The vault file changed, and that secret is no longer where it was.");
    }
  }

  // The file is no longer the one the view was shown, so a place in it no longer means the same secret. It is read again and the secret is
  // looked for by its names: found once, what was typed stays; otherwise the choice starts over, since two that look alike cannot be told apart.
  async function moved() {
    const old = form.secret;
    markStale();
    view = await readSecrets({});
    const twins = view.secrets.filter((secret) => sameSecret(secret, old));
    if (twins.length === 1) return Boolean((form.secret = twins[0]));
    form = null;
    narrowed = false;
    showChoose([{ tone: "warn", title: "The vault file changed, so nothing was saved", text: `${nameOf(old)} is no longer where it was, or can no longer be told from another. Choose it again.` }]);
    return false;
  }

  function paint() {
    steps.replaceChildren(...stepItems(step, { choose: () => showChoose([]), values: showValues }));
    say("");
    const close = (label) => button({ label, onclick: () => dialog.dismiss() });
    if (step === "choose") foot.replaceChildren(ask, h("span", { class: "spacer" }), options, close("Close"));
    if (step === "values") foot.replaceChildren(ask, tally, h("span", { class: "spacer" }), options, close("Cancel"), check);
    if (step === "values") heard();
    body.scrollTop = 0;
    // What had the focus may have just been taken off the page. It stays inside the sheet, so the keyboard goes on working it.
    if (!dialog.panel.contains(document.activeElement)) dialog.panel.focus({ preventScroll: true });
  }

  // Something in the form changed: what went wrong with the last try no longer stands, and the way on opens once a value is entered.
  function heard() {
    say("");
    tally.textContent = form.tally();
    check.hidden = form.rows.length === 0;
    check.disabled = !form.dirty();
    check.title = form.dirty() ? "Shows what saving does before anything is written" : "Enter a new value first.";
  }

  function showChoose(remarks) {
    step = "choose";
    const onCheck = () => leaveFor(VALIDATE_PATH);
    if (view.secrets.length === 0) {
      content.replaceChildren(nothingNotice(view.files, { onCreate: () => leaveFor(INIT_PATH), onVault: () => leave(() => showInList({})), onCheck }));
      return paint();
    }
    const fitting = narrowed && view.matched ? view.matched.map((position) => view.secrets[position]) : null;
    const said = [...remarks, ...listRemarks({ files: view.files, fitting, wanted, onEvery: () => ((narrowed = false), showChoose([])), onCheck })];
    list.show({ secrets: fitting?.length > 0 ? fitting : view.secrets, several: new Set(view.secrets.map((secret) => secret.source)).size > 1, soonDays: view.soon_days, remarks: said });
    content.replaceChildren(list.element);
    paint();
    list.search.input.focus({ preventScroll: true });
  }

  async function pick(secret) {
    const other = form && idOf(form.secret) !== idOf(secret);
    if (other && form.dirty() && !(await confirmAction({ title: `Drop what you entered for ${nameOf(form.secret)}?`, body: "Its new values are not saved, and choosing another secret empties them.", confirm: "Drop them", tone: "danger" }))) return;
    if (!form || other) {
      copied.clear();
      form = createForm({ secret, today: view.today, marked: wanted.key, readPresent, onCopied: (key) => copied.add(key), onChange: heard, onShowLogin: () => leave(() => showInList({ key: `${secret.source}\n${secret.index}` })) });
    }
    showValues();
  }

  function showValues() {
    step = "values";
    content.replaceChildren(form.element);
    paint();
    form.focus();
  }

  function showCheck() {
    const found = form.problem();
    if (found) return (say(found[0]), found[1]?.focus({ preventScroll: true }), found[1]?.scrollIntoView({ block: "center" }));
    change = form.read();
    step = "check";
    const one = change.replaced.length === 1 && change.replaced[0].key.length <= 24;
    const go = busyButton({ label: trial ? "Run the trial" : `Replace ${one ? change.replaced[0].key : plural(change.replaced.length, "value")}`, glyph: "check", tone: "primary", title: "Ctrl or ⌘ with Enter does this too" }, save);
    content.replaceChildren(reviewView({ secret: form.secret, change, path: fileOf(form.secret).path, today: view.today, trial, readPresent, onCopied: (key) => copied.add(key) }));
    paint();
    foot.replaceChildren(ask, h("span", { class: "spacer" }), button({ label: "Back", glyph: "back", onclick: showValues }), go);
  }

  async function save() {
    const secret = form.secret;
    let result;
    try {
      result = await saveRotation({ source: secret.source, version: fileOf(secret).version, index: secret.index, secret_index: secret.secret_index, values: change.values, date: change.date, ...(change.everyChanged && { every: change.every || null }), dry_run: trial });
    } catch (error) {
      if (error.status !== 409 && error.status !== 404) return say(error.message);
      if (!(await moved().catch((failure) => (say(failure.message), false)))) return;
      showCheck();
      return say("The vault file changed after this view read it, so nothing was saved. It has been read again and this secret is still there: check once more, then save.");
    }
    step = "done";
    const more = view.secrets.filter((other) => (other.state === "due" || other.state === "soon") && idOf(other) !== idOf(secret)).length;
    content.replaceChildren(doneView({ secret, result, today: view.today, copied: [...copied], onLoad: () => leaveFor(LOAD_PATH, { login_name: secret.login, secret_name: secret.secret, secrets_source: kindOf(secret.source) }) }));
    paint();
    if (result.status === "validated") return foot.replaceChildren(ask, h("span", { class: "spacer" }), button({ label: "Back to the values", glyph: "back", onclick: showValues }), busyButton({ label: "Save it for real", glyph: "check", tone: "primary" }, () => ((trial = false), save())));
    form = null;
    markStale();
    foot.replaceChildren(ask, h("span", { class: "spacer" }), button({ label: more > 0 ? `Replace another · ${more} more due` : "Replace another", glyph: "refresh", onclick: () => ((narrowed = false), load()) }), button({ label: "Done", tone: "primary", onclick: () => dialog.close() }));
  }

  async function load() {
    step = "choose";
    content.replaceChildren(...skeleton(5, "row"));
    paint();
    try {
      view = await readSecrets(narrowed ? wanted : {});
    } catch (error) {
      return content.replaceChildren(loadProblem(error, { retry: load, tools, path: PATH }));
    }
    const fitting = view.matched?.map((position) => view.secrets[position]) ?? [];
    if (fitting.length === 1 && !on(preset.interactive)) return pick(fitting[0]);
    showChoose([]);
  }

  dialog.panel.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
    if (step === "values" && form.rows.length > 0) showCheck();
    else if (step === "check") foot.querySelector(".btn.primary")?.click();
  });
  load();
}
