import { HttpError, request } from "../../../../scripts/state";
import { h, icon } from "../../../../scripts/dom";
import { button, field, segmented, textBox } from "../../widgets";
import { API } from "./words";
import { olderServer } from "../../server_restart";

// How an encrypted copy is locked: for this machine's own GPG key, which is what the command does when it is given no password, or with a
// password. A machine without a key of its own is left with the password, and the reason is said under the choice.
// The password stays in its box until the run it is typed for takes it; `clear()` empties the box once that run has worked.
// `toArguments()` gives what the lock adds to the command. A typed password reaches the run through a private file the server writes
// (`secret` names it, for `removeSecret` once the run is over), so it is in no task's arguments.
export function createLock({ ownKey, onChange }: { ownKey: boolean; onChange: () => void }) {
  let method: "password" | "key" = ownKey ? "key" : "password";
  const box = textBox("", { type: "password", autocomplete: "off", placeholder: "The password of the encrypted copy", "aria-label": "Password of the encrypted copy", oninput: () => onChange() });
  const reveal = button({ glyph: "eye", small: true, tone: "ghost", title: "Show or hide the password", onclick: () => (box.type = box.type === "password" ? "text" : "password") });
  const hint = h("p", { class: "field-hint" });
  const typed = h("div", { class: "projects-lock-typed" }, box, reveal);
  const picker = segmented([["key", "This machine's GPG key"], ["password", "A password"]], (picked) => {
    method = picked;
    paint();
    onChange();
    if (method === "password") box.focus();
  });
  const keyButton = picker.element.querySelector("button");
  keyButton!.disabled = !ownKey;
  const noKey = !ownKey && h("p", { class: "projects-lock-reason" }, icon("info", 14), h("span", { text: "GPG has no key of this machine's own, so a copy can only be locked with a password here." }));

  function paint() {
    picker.set(method);
    typed.hidden = method !== "password";
    hint.textContent = method === "key" ? "Only a machine that holds this key can open the copy. Nothing is typed." : "Anyone with the password can open the copy, on any machine. This one run reads it from a private file, which is removed when the run ends.";
  }
  paint();
  return {
    element: h("div", { class: "projects-lock" }, field("How the copy is locked", picker.element), typed, hint, noKey),
    method: () => method,
    problem: () => (method === "password" && box.value === "" ? "Type the password of the encrypted copy." : ""),
    clear: () => (box.value = ""),
    select: () => box.select(),
    async toArguments() {
      if (method !== "password") return { arguments: [], secret: null };
      const { path } = await request<{ path: string }>("POST", `${API}/secret`, { password: box.value }).catch((error: Error) => {
        // A server started before this address existed answers that it is not there.
        throw error instanceof HttpError && error.status === 404 ? new Error(olderServer()) : error;
      });
      return { arguments: ["--password-file", path], secret: path };
    },
  };
}

export const removeSecret = (path: string | null) => path && request("DELETE", `${API}/secret?${new URLSearchParams({ path })}`).catch(() => {});
