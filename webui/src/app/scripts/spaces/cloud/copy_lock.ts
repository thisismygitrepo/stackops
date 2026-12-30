import { h, icon } from "../../../../scripts/dom";
import { createCombo } from "../../combo";
import { iconButton, segmented } from "../../widgets";
import type { CopyOptions, CopyWay, LockMethod } from "./copy_words";

export type Lock = ReturnType<ReturnType<typeof createLock>["read"]>;

const METHOD_LABELS = { password: "A password I type", vault: "A password from my vault", key: "My own key" };
const WORDS = {
  upload: {
    password: "Encrypted on this computer before it leaves. Whoever has the password can open it, and nothing can if the password is lost.",
    vault: "Encrypted with the value named PASSWORD under this login in your vault. It is read when the upload starts and never shows here.",
    key: "Encrypted for your own GPG key. Only a computer that holds the private half of that key can open it, and no password is involved.",
  },
  download: {
    password: "The password it was locked with.",
    vault: "Unlocked with the value named PASSWORD under this login in your vault. It is read when the download starts and never shows here.",
    key: "Unlocked with your GPG key, if it was locked for that key. GPG may ask for the key's passphrase in a window of its own.",
  },
};
const ASKED_LATER = "You are asked for the password in the Activity panel when it starts. On this system a password typed here could not be passed on unseen.";
const VAULT_HINT = "A password kept in your vault, as a login with a value named PASSWORD, could be picked here instead of typed.";

// A box for a password: dots until the eye is pressed, and the browser is told it is a new one so it offers no saved password. What is
// typed lives in the box alone, for as long as the sheet is open. It is read when the run starts, sent to the server once, and written nowhere else.
const secretBox = (label: string, oninput: () => void) => h("input", { class: "text-input", type: "password", autocomplete: "new-password", spellcheck: "false", autocapitalize: "off", "aria-label": label, placeholder: label, oninput });

// How a thing is locked before an upload, or unlocked after a download: with a typed password, with one the vault holds under a login, or
// with the person's own GPG key. Only the ways this machine has are offered. `locks` is what the server said of this machine, `start` a
// method and a vault login to begin with. `read()` gives `{ method, problem, password, vaultName, asked }`; `asked` says the command will
// ask for the password in the console, which is the case where a typed one cannot be handed over.
export function createLock({ way, locks, start, onChange }: Pick<CopyOptions, "locks" | "onChange"> & { way: CopyWay; start: CopyOptions["asked"]["lock"] }) {
  const names = locks.vault_passwords;
  const methods = ["password", names.length > 0 && "vault", locks.own_key && "key"].filter((method): method is LockMethod => Boolean(method));
  let method: LockMethod = start && methods.includes(start.method) ? start.method : "password";
  let vaultName = start && names.includes(start.vaultName) ? start.vaultName : (names[0] ?? "");

  const first = secretBox(way === "upload" ? "Password" : "Password it was locked with", () => onChange());
  const again = secretBox("The same password again", () => onChange());
  const boxes = way === "upload" ? [first, again] : [first];
  const eye = iconButton("eye", "Show what is typed", () => {
    const hide = first.type !== "password";
    for (const box of boxes) box.type = hide ? "password" : "text";
    eye.replaceChildren(icon(hide ? "eye" : "eyeOff", 16));
    eye.title = hide ? "Show what is typed" : "Hide what is typed";
    eye.setAttribute("aria-label", eye.title);
  });
  const typed = h("div", { class: "cloud-copy-secret" }, first, eye, way === "upload" && again);
  const login = createCombo({
    value: vaultName, label: "Login in your vault", glyph: "key", readOnly: true,
    suggest: async () => names.map((name) => ({ value: name, label: name })),
    onPick(option) {
      vaultName = option.value;
      onChange();
    },
  });
  const fields = h("div", { class: "cloud-copy-lock-fields" });
  const words = h("p", { class: "cloud-copy-note" });
  const hint = h("p", { class: "cloud-copy-note dim", text: VAULT_HINT });
  const choice = segmented(methods.map((name) => [name, METHOD_LABELS[name]]), (picked) => {
    method = picked;
    paint();
    onChange();
  });
  const element = h("div", { class: "cloud-copy-lock" }, methods.length > 1 && choice.element, fields, words, hint);

  function paint() {
    choice.set(method);
    const asked = method === "password" && !locks.typed_password;
    fields.replaceChildren(...(method === "vault" ? [login.element] : method === "password" && !asked ? [typed] : []));
    fields.hidden = fields.childElementCount === 0;
    words.textContent = asked ? ASKED_LATER : WORDS[way][method];
    hint.hidden = method !== "password" || names.length > 0 || asked;
  }

  paint();
  return {
    element,
    read() {
      const asked = method === "password" && !locks.typed_password;
      if (method !== "password" || asked) return { method, problem: "", password: "", vaultName, asked };
      const problem = first.value === "" ? "Type the password." : way === "upload" && again.value !== first.value ? "Type the same password in both boxes." : "";
      return { method, problem, password: first.value, vaultName, asked };
    },
  };
}

// What a lock adds to the command: where the password comes from, or that a key is used. `passwordPath` is where the server offers a typed
// password to the run, and is empty when the command asks for it itself. No lock is said outright, so the copy stays as it is even when the
// StackOps defaults name an encryption for copies that say nothing.
export function lockTokens(lock: Lock | null, passwordPath: string) {
  if (!lock) return ["--encryption", "none"];
  if (lock.method === "vault") return ["--password-name", lock.vaultName];
  if (lock.method === "key") return ["--encryption", "asymmetric"];
  return passwordPath ? ["--password-file", passwordPath] : ["--encryption", "symmetric"];
}

export const LOCK_STEPS = { password: "a password", vault: "a password from your vault", key: "your own key" };
