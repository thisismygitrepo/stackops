import { h } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { openDialog } from "../../../overlays.js";
import { button, field } from "../../../widgets.js";

// Asks for the password sudo wants before it lets an administrator's change through. The password goes to the server once, in the request
// that makes the change, and is kept nowhere: not in the page, not in a file, not in an address. `refused` says the last one typed was
// not accepted. Answers with the password, or null when the person backs out.
export function askPassword({ title, refused }) {
  const dialog = openDialog({ label: "Administrator password", size: "small" });
  const box = h("input", { class: "text-input", type: "password", autocomplete: "off", spellcheck: "false", autocapitalize: "off", placeholder: "Your password", "aria-label": "Administrator password", oninput: () => paint() });
  const go = button({ label: "Continue", tone: "primary", onclick: () => dialog.close(box.value) });
  const paint = () => (go.disabled = box.value === "");
  box.addEventListener("keydown", (event) => event.key === "Enter" && !go.disabled && go.click());
  dialog.body.append(
    h("h2", { text: "Administrator password" }),
    h("p", { text: `${title} is an administrator's change. Type the password of your account on ${state.boot.host || "this computer"}. StackOps hands it to sudo for this one change and does not keep it.` }),
    refused && h("p", { class: "autostart-password-refused", role: "alert", text: "That password was not accepted. Check it and try again." }),
    field("Password", box),
    h("div", { class: "dialog-actions" }, button({ label: "Cancel", onclick: () => dialog.close(null) }), go),
  );
  paint();
  box.focus();
  // The box is emptied as the dialog goes, so the browser has nothing left to offer to remember.
  return dialog.closed.then((answer) => {
    box.value = "";
    return typeof answer === "string" && answer !== "" ? answer : null;
  });
}
