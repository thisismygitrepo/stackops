import { h, tildify } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { agentButton } from "../../agent_ask.js";
import { PLACES } from "../../agent_places.js";
import { markStale } from "../../data.js";
import { confirmAction, openDialog } from "../../overlays.js";
import { button, emojiTile, iconButton, notice, skeleton } from "../../widgets.js";
import { plural, titleOf } from "../../words.js";
import { readState, saveSecret } from "./add_api.js";
import { createDetails } from "./add_details.js";
import { doneView } from "./add_done.js";
import { createPlaces } from "./add_keep.js";
import { PASTED_SECRET, serviceFor, shapeFor } from "./add_kinds.js";
import { createLoginField, listed } from "./add_login.js";
import { createStart } from "./add_start.js";
import { createSummary, indexNames, rowNotes } from "./add_summary.js";
import { createValues } from "./add_values.js";
import { createWhen } from "./add_when.js";
import { busyButton, loadProblem, showInList } from "./tools_kit.js";
import { kindOf, placeLabel, valueCount } from "./words.js";

const PATH = "devops vault add";
const LOAD_PATH = "devops vault load";
const SOURCES = { workspace: "workspace", w: "workspace", user: "user", u: "user" };
// What the command can be asked for that this view does not do: take the login from a file, print the format of one, or only check one.
const FORM_ONLY = ["input_path", "schema", "json_output", "non_interactive", "dry_run"];
const GO_LABELS = { new: "Add to the vault", join: "Add to this login", replace: "Replace this login" };
const ABOUT = "A form that adds one secret to a login in a vault file, or replaces a login. It names the values the way programs look for them, fills its rows from pasted .env lines, and says what saving will change before it saves.";

const STYLES = "/assets/app/styles/vault_add.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

const block = (title, ...content) => h("section", { class: "vault-add-block" }, h("h3", { text: title }), ...content);

// Add a secret: a window over the page, like the Vault page's own form for a login and built from that form's rows, since what is typed here
// is a secret and must not be lost to a stray click. On the left what the secret is, on the right where it is kept and what saving will do.
// `preset` holds values by the command's parameter names (`secrets_source`, `custom_path`, `replace`) and, for the callers that know which
// secret they want added, by the names its sibling commands give them: `login_name`, `secret_name` and `keys`, the names of its values.
export async function open({ activity, tools }, { preset = {} } = {}) {
  if (FORM_ONLY.some((name) => preset[name])) return tools.open(PATH, { plain: true, preset });
  const node = state.nodes.get(PATH);
  let dirty = false;
  let sources = [];
  let index = new Map();
  let placeName = "";
  let kind = "api-key";
  let kindPicked = false;
  let parts = null;

  const leave = (next) => confirmAction({ title: "Leave without saving?", body: "What you typed for this secret has not been saved.", confirm: "Discard", tone: "danger" }).then((yes) => yes && (dialog.close(), next?.()));
  const dialog = openDialog({
    label: titleOf(node), size: "vault-add-dialog", holdsWork: () => dirty,
    canDismiss: () => {
      if (dirty) leave();
      return !dirty;
    },
  });
  const warnUnsaved = (event) => dirty && event.preventDefault();
  window.addEventListener("beforeunload", warnUnsaved);
  dialog.closed.then(() => window.removeEventListener("beforeunload", warnUnsaved));

  const main = h("div", { class: "vault-add-main" }, h("div", { class: "vault-add-form" }, skeleton(5, "row")));
  const problem = h("span", { class: "tool-problem", role: "alert" });
  const go = busyButton({ label: GO_LABELS.new, glyph: "check", tone: "primary" }, store);
  const foot = h(
    "footer",
    { class: "vault-add-foot" },
    agentButton(activity, { ...PLACES.vault, title: titleOf(node), commands: [PATH], about: ABOUT, ideas: ["What should I call this value so my program finds it?", "Keep this project's vault file out of Git"] }),
    problem,
    button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with every option it has", onclick: () => tools.open(PATH, { plain: true }) }),
    button({ label: "Cancel", onclick: () => dialog.dismiss() }),
    go,
  );
  dialog.body.append(
    h("header", { class: "file-head" }, emojiTile(node.icon || "➕", node.path, 46), h("div", { class: "file-title" }, h("span", { class: "overline", text: "Vault" }), h("h2", { text: titleOf(node) }), h("p", { class: "vault-add-lede", text: "Keep a key, a token or a password, named the way programs look for it." })), iconButton("close", "Close", () => dialog.dismiss())),
    main,
    foot,
  );
  dialog.panel.addEventListener("keydown", (event) => event.key === "Enter" && (event.metaKey || event.ctrlKey) && go.click());
  go.disabled = true;

  const place = () => sources.find((source) => source.name === placeName);

  // Everything the form holds, as the server is sent it, with what there is to say about it before it is saved.
  function read() {
    const who = parts.login.read();
    const held = parts.values.read();
    const dated = parts.when.read();
    const more = parts.details.read(who);
    const rotation = { ...dated.rotation, ...(more.owner && { owner: more.owner }) };
    const secret = { ...more.secret, values: held.rows, ...(Object.keys(rotation).length > 0 && { rotation }) };
    const body = { source: placeName, version: place().version, how: who.how, login: { name: who.name, ...more.login, secrets: [secret] } };
    return { place: place(), who, rows: parts.values.look(), secret, due: dated.due, body, problem: (who.name === "" ? ["Say which login it is for.", parts.login.input] : null) ?? held.problem ?? more.problem ?? dated.problem };
  }

  function repaint() {
    parts.details.show(parts.login.read(), placeName);
    const plan = read();
    parts.values.remark(rowNotes({ rows: plan.rows, index, place: plan.place, who: plan.who }));
    parts.summary.show(plan);
    go.querySelector("span").textContent = GO_LABELS[plan.who.how];
  }

  // The rows follow the kind, and the names a known service's programs look for, until lines are pasted or the person names them.
  function shape() {
    const made = shapeFor(kind, parts.login.read().name);
    parts.values.shape(made.names);
    parts.details.suggest(made.secret);
    parts.start.set(kind);
  }

  function named() {
    const service = serviceFor(parts.login.read().name);
    if (service && !kindPicked) kind = service.kind;
    if (kind) shape();
    repaint();
  }

  function setPlace(name) {
    placeName = name;
    parts.places.show(sources, placeName);
    parts.login.show(sources, placeName);
    repaint();
  }

  function build() {
    parts = {
      login: createLoginField({ onChange: named, onPlace: setPlace, onList: (term) => (dirty ? leave(() => showInList({ term })) : (dialog.close(), showInList({ term }))) }),
      start: createStart({
        onKind: (id) => {
          kind = id;
          kindPicked = true;
          shape();
        },
        onLines: (pairs) => {
          kind = null;
          parts.start.set(kind);
          parts.values.fill(pairs);
          parts.details.suggest(PASTED_SECRET);
        },
      }),
      values: createValues({ onChange: repaint, onLines: (text) => parts.start.take(text), onTyped: () => (dirty = true) }),
      when: createWhen({ onChange: repaint }),
      details: createDetails({ sources, onChange: repaint }),
      places: createPlaces({ onPick: setPlace }),
      summary: createSummary(),
    };
    const form = h(
      "div",
      { class: "vault-add-form" },
      block("Which login is it for?", parts.login.element),
      block("What kind of secret is it?", parts.start.element),
      block("Its values", parts.values.element, h("p", { class: "field-hint", text: "A value's name is the variable a terminal or a program finds it under. What you type is covered; the eye on a row shows it." })),
      parts.when.element,
      parts.details.element,
    );
    form.addEventListener("input", (event) => (dirty ||= event.isTrusted));
    // What went wrong with the last try stays until the person does something about it.
    for (const happening of ["input", "click"]) form.addEventListener(happening, () => (problem.textContent = ""));
    main.replaceChildren(form, h("aside", { class: "vault-add-rail" }, h("section", {}, h("h3", { text: "Where it is kept" }), parts.places.element), parts.summary.element));
  }

  async function store() {
    const plan = read();
    problem.textContent = plan.problem?.[0] ?? "";
    if (plan.problem) return parts.details.holds(plan.problem[1]) ? parts.details.reveal(plan.problem[1]) : plan.problem[1]?.focus();
    const { match } = plan.who;
    const sure = plan.who.how !== "replace" || (await confirmAction({
      title: `Replace ${plan.who.name}?`, confirm: "Replace it", tone: "danger",
      body: `Its ${plural(match.secrets.length, "secret")} (${listed(match.secrets.map((secret) => secret.name))}) and ${plural(valueCount(match), "value")} are removed from ${tildify(plan.place.path, state.boot.home)}, and what you entered takes their place. This cannot be undone.`,
    }));
    if (!sure) return;
    try {
      const saved = await saveSecret(plan.body);
      dirty = false;
      markStale();
      const done = doneView({
        plan, saved,
        onList: () => (dialog.close(), showInList({ key: `${placeName}\n${saved.index}` })),
        onLoad: () => (dialog.close(), tools.open(LOAD_PATH, { preset: { secrets_source: kindOf(placeName), login_name: plan.who.name, secret_name: plan.secret.name } })),
        onAgain: () => (dialog.close(), open({ activity, tools }, { preset: { custom_path: saved.path } })),
        onClose: () => dialog.close(),
      });
      main.replaceChildren(done.body);
      foot.replaceChildren(...done.foot);
      dialog.panel.classList.add("vault-add-short");
      // The box the focus was in is gone with the form.
      done.foot.at(-1).focus();
    } catch (error) {
      problem.textContent = error.message;
      // The file is not the one the view described. It is read again, so what the view says is true of the file as it is now; what was typed stays.
      if (error.status === 409) await load(true);
    }
  }

  // `again` reads the files anew under a form that is already filled in, after a save found them changed.
  async function load(again) {
    let answer;
    try {
      answer = await readState();
    } catch (error) {
      if (again) problem.textContent = error.message;
      else main.replaceChildren(loadProblem(error, { retry: () => load(false), tools, path: PATH }));
      dialog.panel.classList.toggle("vault-add-short", !again);
      return;
    }
    sources = answer.sources;
    index = indexNames(sources);
    const usable = sources.filter((source) => !source.problem);
    const byPath = preset.custom_path && usable.find((source) => [source.path, tildify(source.path, state.boot.home)].includes(preset.custom_path));
    // A file of the person's own choosing is not one of this folder's vault files: the command's own form takes any file.
    if (preset.custom_path && !byPath && !again) return (dialog.close(), tools.open(PATH, { plain: true, preset }));
    go.disabled = usable.length === 0;
    dialog.panel.classList.toggle("vault-add-short", usable.length === 0);
    if (usable.length === 0) {
      dirty = false;
      return main.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "No vault file here can be read", body: "A secret is kept in a vault file, and something is wrong with every one this folder has. Repair the file first: its page says what is wrong, and where.", action: h("a", { class: "btn small", href: "#/vault/file" }, h("span", { text: "See the vault file" })) }));
    }
    const wanted = again ? placeName : (byPath?.name ?? SOURCES[preset.secrets_source] ?? "user");
    if (!again) build();
    setPlace((usable.find((source) => source.name === wanted) ?? usable.find((source) => source.name === "user") ?? usable[0]).name);
    if (again) return;
    if (preset.replace === true) parts.login.choose("replace");
    if (typeof preset.secret_name === "string" && preset.secret_name) parts.details.name(preset.secret_name);
    const keys = [preset.keys ?? []].flat().filter((key) => typeof key === "string" && key);
    if (keys.length > 0) kind = null;
    const name = [preset.login_name, preset.name].find((given) => typeof given === "string" && given) ?? "";
    parts.login.set(name);
    if (keys.length > 0) {
      parts.start.set(kind);
      parts.values.shape(keys);
    }
    if (name) parts.values.focus();
    else parts.login.arrive();
  }

  await load(false);
}
