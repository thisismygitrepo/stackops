import { type LoadSecret, type LoadRow, type LoadStart, type Clash, clashesOf, loginLabel, rivalsOf, secretLabel, variablesOf } from "./load_words";
import { h, icon } from "../../../../scripts/dom";
import { avatar, button, iconButton, notice, pill, sectionHead } from "../../widgets";
import { plural } from "../../words";
import { mark } from "./tools_kit";
import { copyPending, telling } from "./words";

type Read = (secret: LoadSecret, name: string) => Promise<string>;
type Keep = (clash: Clash, kept: LoadSecret) => void;

const COPIED_MILLISECONDS = 1200;

// What is said under a name that is not simply new to what is started, and the tone of its mark. `what` is "terminal" or "program".
function standing(variable: LoadRow, what: string) {
  const others = variable.givers.slice(1).map((giver) => secretLabel(giver.secret)).join(", ");
  if (variable.clash) return { tone: "bad", text: `Also given by ${others}, with another value. Settle it above.` };
  if (variable.terminal === "other") return { tone: "warn", text: `A ${what} started here already has ${variable.name}. In this one the vault's value takes its place.` };
  if (variable.repeat) return { tone: "note", text: `Also given by ${others}, with the same value.` };
  if (variable.terminal === "same") return { tone: "note", text: `A ${what} started here already has this very value.` };
  return null;
}

// One name the terminal would get, and how it stands. The value is not in the page: Show fetches it into this row until it is hidden
// again, and Copy puts it on the clipboard without showing it.
function variableRow(variable: LoadRow, what: string, read: Read) {
  const giver = variable.givers[0];
  const state = standing(variable, what);
  const value = h("code", { class: "vault-load-value", hidden: true });
  let open = false;
  const fetch = () => read(giver.secret, variable.name);
  const eye = iconButton("eye", `Show the value of ${variable.name}`, telling(async () => {
    const whole = open ? "" : await fetch();
    open = !open;
    value.hidden = !open;
    value.textContent = whole === "" ? "Empty" : whole;
    value.classList.toggle("blank", whole === "");
    eye.replaceChildren(icon(open ? "eyeOff" : "eye", 16));
    eye.title = `${open ? "Hide" : "Show"} the value of ${variable.name}`;
    eye.setAttribute("aria-label", eye.title);
  }));
  const copy = iconButton("copy", `Copy the value of ${variable.name}`, telling(async () => {
    if (!(await copyPending(fetch))) return;
    copy.replaceChildren(icon("check", 16));
    setTimeout(() => copy.replaceChildren(icon("copy", 16)), COPIED_MILLISECONDS);
  }));
  return h(
    "li",
    { class: `vault-load-var ${state?.tone ?? ""}` },
    state ? mark(state.tone, 13) : h("i", { class: "vault-load-dot" }),
    h(
      "div",
      { class: "vault-load-var-text" },
      h("span", { class: "vault-load-var-name" }, h("code", { text: variable.name }), variable.json && pill("JSON")),
      state && h("p", { class: "vault-load-var-note", text: state.text }),
      value,
    ),
    // Two values under one name: neither is the one the terminal gets, so there is none to show.
    !variable.clash && h("span", { class: "vault-load-var-actions" }, eye, copy),
  );
}

// The names one secret brings, under the secret. A name several ticked secrets give stands under the first of them.
function giverBlock(secret: LoadSecret, variables: LoadRow[], what: string, read: Read) {
  return h(
    "section",
    { class: "vault-load-giver" },
    h("header", { title: secretLabel(secret) }, avatar(secret.login, 24), h("strong", { text: loginLabel(secret) }), h("span", { text: secret.name }), h("span", { class: "spacer" }), h("span", { class: "dim", text: plural(variables.length, "variable") })),
    h("ul", { class: "vault-load-vars" }, variables.map((variable) => variableRow(variable, what, read))),
  );
}

// The names that ticked secrets give different values. The command loads a single value per name and refuses such a selection, so for each
// clash one side has to go: a button per secret keeps that one and unticks the ones that disagree with it.
function clashBlock(clashes: Clash[], what: string, onKeep: Keep) {
  const names = clashes.reduce((total, clash) => total + clash.names.length, 0);
  return h(
    "div",
    { class: "vault-load-clashes", role: "alert" },
    h("header", {}, mark("bad", 14), h("div", {}, h("strong", { text: `${plural(names, "name")} would get two different values` }), h("p", { text: `A ${what} holds one value under a name, and the command will not choose between them. Keep one side:` }))),
    clashes.map((clash) =>
      h(
        "div",
        { class: "vault-load-clash" },
        h("code", { text: clash.names.join(", ") }),
        h("div", { class: "vault-load-clash-keep" }, clash.secrets.map((secret) => button({ label: secretLabel(secret), small: true, title: `Keeps ${secretLabel(secret)} ticked and unticks ${rivalsOf(clash, secret).map(secretLabel).join(", ")}`, onclick: () => onKeep(clash, secret) }))),
      ),
    ),
  );
}

// What the terminal, or the program, would get from the ticked secrets, before anything starts: every name, the secret it comes from, the
// names two ticked secrets fight over, and the ones it has already. `read(secret, name)` gives a promise of one value as text.
export function createPreview({ read, onKeep }: { read: Read; onKeep: Keep }) {
  const count = h("span", { class: "count" });
  const flags = h("span", { class: "vault-load-flags" });
  const body = h("div", { class: "vault-load-preview-body" });
  // Only the head is announced as it changes: the count, and whether something is in the way.
  const head = sectionHead("What the terminal gets", count, h("span", { class: "spacer" }), flags);
  head.setAttribute("role", "status");
  const element = h("section", { class: "vault-load-preview" }, head, body);

  return {
    element,
    // `start` is what the secrets are for, "shell" or "program".
    show(chosen: LoadSecret[], start: LoadStart) {
      const what = start === "shell" ? "terminal" : "program";
      head.firstElementChild!.textContent = `What the ${what} gets`;
      const variables = variablesOf(chosen);
      const clashes = clashesOf(variables);
      const replaced = variables.filter((variable) => !variable.clash && variable.terminal === "other").length;
      count.textContent = chosen.length > 0 ? plural(variables.length, "variable") : "";
      flags.replaceChildren(...[clashes.length > 0 && pill(clashes.length === 1 ? "1 clash" : `${clashes.length} clashes`, "bad"), replaced > 0 && pill(`${replaced} already set`, "warn")].filter((item) => !!item));
      if (chosen.length === 0) {
        body.replaceChildren(notice({ glyph: "terminal", title: "Nothing ticked yet", body: "Tick a secret and the variables it would set are listed here, before anything starts. No value is shown unless you ask for it." }));
        return { variables, clashes };
      }
      const givers = new Map<LoadSecret, LoadRow[]>();
      for (const variable of variables) givers.set(variable.givers[0].secret, [...(givers.get(variable.givers[0].secret) ?? []), variable]);
      body.replaceChildren(...(clashes.length > 0 ? [clashBlock(clashes, what, onKeep)] : []), ...[...givers].map(([secret, brought]) => giverBlock(secret, brought, what, read)));
      return { variables, clashes };
    },
  };
}
