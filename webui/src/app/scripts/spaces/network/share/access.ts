import type * as Wire from "../../../../../api/contracts";
import { debounce, h, icon } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
import { button, copyChip, field, segmented, textBox } from "../../../widgets";
import { API } from "../words";
import { SHARE_API } from "./kit";

const PASSWORD_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const PASSWORD_LENGTH = 14;
const PORT_PAUSE_MILLISECONDS = 300;

export function makePassword(length = PASSWORD_LENGTH) {
  return [...crypto.getRandomValues(new Uint32Array(length))].map((number) => PASSWORD_LETTERS[number % PASSWORD_LETTERS.length]).join("");
}

// One pick between a few, small enough to sit in a card: the choices in a row, and under them a sentence on the one that is picked.
// `options` are `[id, label, sentence]`; `blocked` maps a choice to why it cannot be picked here, which is shown on hover and when it is the only reason left.
export function pickOne(options: string[][], { value, blocked = {}, onPick }: { value: string; blocked?: Record<string, string | undefined>; onPick: (value: string) => void }) {
  const hint = h("p", { class: "field-hint" });
  const notes = Object.values(blocked).length > 0 ? h("p", { class: "share-blocked", text: Object.values(blocked).join(" ") }) : null;
  const control = segmented(options.map(([id, label]) => [id, label]), (picked) => set(picked));
  [...control.element.querySelectorAll("button")].forEach((item, index) => {
    const why = blocked[options[index][0]];
    item.disabled = Boolean(why);
    if (why) item.title = why;
  });
  function set(picked: string, silent: boolean = false) {
    control.set(picked);
    hint.textContent = options.find(([id]) => id === picked)![2];
    if (!silent) onPick(picked);
  }
  set(value, true);
  return { element: h("div", { class: "share-pick" }, control.element, hint, notes), set: (picked: string) => set(picked, true) };
}

// Who may open what is shared: the quick password this machine keeps, a new one made here to hand over, one of your own, or nobody asked at all.
// `toArguments()` gives what the command is passed. A password from this page reaches it through a private file (`secret` names it, for
// removing it once the command has read it), so it is in no task's arguments.
export function createAccess({ overview, subject, onChange }: {overview: Wire.ShareOverview; subject: string; onChange: () => void}) {
  let mode = overview.quick_password ? "quick" : "made";
  let made = makePassword();
  const user = textBox("", { placeholder: overview.user, "aria-label": "Username", oninput: () => onChange() });
  const own = textBox("", { type: "password", placeholder: "At least a few characters", "aria-label": "Password", autocomplete: "new-password", oninput: () => onChange() });
  const reveal = button({ glyph: "eye", small: true, tone: "ghost", title: "Show or hide the password", onclick: () => (own.type = own.type === "password" ? "text" : "password") });
  const madeHolder = h("div", { class: "share-made" });
  const warning = h("p", { class: "network-reason" }, icon("alert", 14), h("span", { text: `Anyone who can reach this machine's address gets ${subject} without being asked anything.` }));
  const paintMade = () => madeHolder.replaceChildren(copyChip(made), button({ label: "Another", glyph: "refresh", small: true, tone: "ghost", onclick: () => ((made = makePassword()), paintMade()) }), h("span", { class: "dim", text: "Hand this to whoever opens the link. It is shown again once sharing starts." }));
  const panes = { made: madeHolder, own: h("div", { class: "share-own" }, own, reveal), none: warning };
  const choices = pickOne(
    [["quick", "Quick password", "The password saved on this machine as its quick password."], ["made", "A new one", "A password made up here, for this share only."], ["own", "My own", "Type the password to use."], ["none", "No password", "Nobody is asked anything."]],
    { value: mode, blocked: overview.quick_password ? {} : { quick: "No quick password is saved on this machine, so that choice is off." }, onPick: (picked) => ((mode = picked), paint(), onChange()) },
  );
  const userField = field("Username", user, `Leave empty for ${overview.user}.`);
  function paint() {
    for (const [name, pane] of Object.entries(panes)) pane.hidden = name !== mode;
    userField.hidden = mode === "none";
  }
  paintMade();
  paint();
  return {
    element: h("div", { class: "share-access" }, choices.element, ...Object.values(panes), userField),
    problem: () => (mode === "own" && own.value === "" ? "Type the password to use." : ""),
    describe: () => ({ mode, user: mode === "none" ? "" : user.value.trim() || overview.user, password: mode === "made" ? made : null }),
    async toArguments() {
      if (mode === "none") return { arguments: ["--no-auth"], secret: null };
      const named = user.value.trim() === "" ? [] : ["--username", user.value.trim()];
      if (mode === "quick") return { arguments: named, secret: null };
      const { path } = await request<{ path: string }>("POST", `${SHARE_API}/secret`, { password: mode === "made" ? made : own.value });
      return { arguments: [...named, "--password-file", path], secret: path };
    },
  };
}

export const removeSecret = (path: string | null) => path && request<void>("DELETE", `${SHARE_API}/secret?${new URLSearchParams({ path })}`).catch(() => {});

// Who can reach it: the network this machine is on, this machine alone, or the internet through an ngrok tunnel. `local` is offered where the
// command can bind to one address.
export function createReach({ overview, local, onChange }: {overview: Wire.ShareOverview; local: boolean; onChange: () => void}) {
  let reach = "lan";
  const options = [["lan", "This network", overview.lan_address ? `Devices on the same network open it at ${overview.lan_address}.` : "Devices on the same network."], ...(local ? [["local", "This machine only", "Nothing outside this machine can open it."]] : []), ["internet", "The internet", "A public address through an ngrok tunnel, for someone anywhere."]];
  const blocked = { ...(overview.lan_address ? {} : { lan: "This machine has no address on a local network right now." }), ...(overview.tools.ngrok ? {} : { internet: "The internet needs ngrok, which is not installed here." }) };
  if (blocked.lan && local) reach = "local";
  const choices = pickOne(options, { value: reach, blocked, onPick: (picked) => ((reach = picked), onChange()) });
  return { element: choices.element, value: () => reach, toArguments: () => (reach === "internet" ? ["--over-internet"] : reach === "local" ? ["--host", "127.0.0.1"] : []) };
}

// The port to serve on. Empty means any free one, which is what the commands do by default; a typed one is checked as it is typed.
export function createPort({ onChange }: {onChange: () => void}) {
  let state = { port: "", free: true };
  const note = h("span", { class: "network-fwd-port" });
  const box = textBox("", { inputmode: "numeric", placeholder: "Any free port", "aria-label": "Port" });
  const check = debounce(async () => {
    const typed = box.value.trim();
    if (typed === "") {
      state = { port: "", free: true };
      note.replaceChildren();
    } else {
      const answer = await request<Wire.PortAnswer>("GET", `${API}/forwards/port?${new URLSearchParams({ port: typed })}`).catch((error) => ({ free: false, reason: error.message }));
      if (typed !== box.value.trim()) return;
      state = { port: typed, free: answer.free };
      note.className = `network-fwd-port ${answer.free ? "good" : "bad"}`;
      note.replaceChildren(icon(answer.free ? "check" : "alert", 14), h("span", { text: answer.free ? `Port ${typed} is free` : answer.reason }));
    }
    onChange();
  }, PORT_PAUSE_MILLISECONDS);
  box.addEventListener("input", check);
  return { element: h("div", { class: "share-port" }, field("Port", box), note), problem: () => (state.free && state.port === box.value.trim() ? "" : "Choose a port that is free, or leave it empty."), toArguments: () => (state.port === "" ? [] : ["--port", state.port]) };
}

// A switch with a sentence beside it.
export function createSwitch({ label, hint, on = false, onChange = () => {} }: {label: string; hint?: string; on?: boolean; onChange?: (value: boolean) => void }) {
  let value = on;
  const element = h("button", { class: "toggle-row", type: "button", role: "switch", "aria-checked": String(value), onclick: () => ((value = !value), element.setAttribute("aria-checked", String(value)), onChange(value)) }, h("span", { class: "share-switch-text" }, h("strong", { text: label }), h("span", { text: hint })), h("i", { class: "switch" }));
  return { element, value: () => value };
}
