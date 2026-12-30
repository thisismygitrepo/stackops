import { type CopySource, capital, fileWords, fromOf } from "./copy_words";
import type { AppContext } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { h } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { button, copyText, pathChip, pill } from "../../widgets";
import { plural } from "../../words";
import { readTarget } from "./copy_api";
import { mark, showInList } from "./tools_kit";
import { valueCount } from "./words";

type CopyReceipt = { done: Wire.VaultSubsetCopied; logins: Wire.VaultListedLogin[]; source: CopySource; way: string };

const CHECK_PATH = "devops vault validate";
const LOCK_PATH = "devops data encrypt";
const HELD_SHOWN = 14;
const COPIED_MILLISECONDS = 1200;

// The file as it reads now, asked of the server once the copy is made: that it is a vault file, and that every login sent is in it as it is
// in the file it came from. The comparing is the server's, which holds the values; the page still holds none.
async function readBack({ done, logins, source, way, holder }: CopyReceipt & { holder: HTMLElement }) {
  let back;
  try {
    back = await readTarget(fromOf(source), done.path);
  } catch {
    holder.replaceChildren(mark("warn"), h("p", { text: "The file could not be read back to check it. The copy itself was made." }));
    return;
  }
  if (back.state !== "vault") {
    holder.replaceChildren(mark("bad"), h("p", { text: "Read back, the file does not open as a vault file. Something else changed it right after the copy." }));
    return;
  }
  const there = new Set(back.holds.flatMap((held) => held.twins));
  const whole = back.version === source.version && logins.every((login) => there.has(login.index));
  const fresh = way === "append" ? back.holds.length - done.copied : 0;
  holder.replaceChildren(
    mark(whole ? "good" : "note"),
    h(
      "div",
      {},
      h("p", {
        text: whole
          ? `Read back and checked: it opens as a vault file, and ${logins.length === 1 ? "the login is in it exactly as it is" : `${logins.length === 2 ? "both" : `all ${logins.length}`} logins are in it exactly as they are`} in the file ${logins.length === 1 ? "it" : "they"} came from.`
          : `Read back, it opens as a vault file with ${plural(back.holds.length, "login")}. One of the two files changed since the copy, so the logins could not be compared.`,
      }),
      h(
        "ul",
        { class: "vault-copy-held", "aria-label": "The logins the file holds now" },
        fresh > 0 && h("li", { class: "dim", text: `${plural(fresh, "login")} it held before` }),
        back.holds.slice(fresh, fresh + HELD_SHOWN).map((held) => h("li", { class: "new" }, h("span", { text: held.account ? `${held.name} · ${held.account}` : held.name }), pill("New", "good"))),
        back.holds.length - fresh > HELD_SHOWN && h("li", { class: "dim", text: `and ${back.holds.length - fresh - HELD_SHOWN} more` }),
      ),
    ),
  );
}

// How the copy ended: what was written and where, the file read back, and what a person would do next. `logins` are the ones sent, `source`
// the file they came from, `way` how a file already there was treated, and `close` shuts the sheet for a next step that leads elsewhere.
export function doneView({ done, logins, source, way, tools, close }: CopyReceipt & { tools: AppContext["tools"]; close(): void }) {
  const values = logins.reduce((total, login) => total + valueCount(login), 0);
  const file = done.listed ? capital(fileWords(done.listed)) : "The file";
  const check = h("div", { class: "vault-copy-check-back", role: "status" }, mark("busy"), h("p", { text: "Reading the file back" }));
  const copyPath = button({
    label: "Copy the path", glyph: "copy",
    onclick: async () => {
      if (!(await copyText(done.path))) return;
      copyPath.querySelector("span")!.textContent = "Copied";
      setTimeout(() => (copyPath.querySelector("span")!.textContent = "Copy the path"), COPIED_MILLISECONDS);
    },
  });
  const leave = (action: () => void) => () => {
    close();
    action();
  };
  readBack({ done, logins, source, way, holder: check });
  return h(
    "div",
    { class: "vault-copy-done" },
    mark("good", 26),
    h("h2", { text: `${way === "append" ? "Added" : "Copied"} ${plural(done.copied, "login")}` }),
    h("p", { text: `${plural(done.secrets, "secret")} and ${plural(values, "value")} went with ${done.copied === 1 ? "it" : "them"}. ${file} now holds ${plural(done.holds, "login")}.` }),
    pathChip(done.path),
    check,
    h(
      "div",
      { class: "vault-copy-next" },
      copyPath,
      ...(done.listed
        ? [
            button({ label: "Show in the list of logins", glyph: "arrow", onclick: leave(() => showInList({ key: `${done.listed}\n${done.holds - done.copied}` })) }),
            state.nodes.has(CHECK_PATH) && button({ label: "Check the vault file", glyph: "check", onclick: leave(() => tools.open(CHECK_PATH)) }),
          ]
        : [state.nodes.has(LOCK_PATH) && button({ label: "Lock it with a password", glyph: "lock", title: "Encrypt the copy, so it can be sent or stored safely", onclick: leave(() => tools.open(LOCK_PATH, { preset: { path: done.path } })) })]),
    ),
    h("p", {
      class: "vault-copy-done-note",
      text: done.listed
        ? "That file is one of the vault files the Vault page lists, so the logins are in its list now."
        : "The copy holds the values themselves. Only its permissions protect it, and they let you alone read it. Remove it once it has done its job.",
    }),
  );
}
