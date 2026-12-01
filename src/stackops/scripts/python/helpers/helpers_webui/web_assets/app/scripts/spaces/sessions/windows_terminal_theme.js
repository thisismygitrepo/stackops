import { h, icon, toast } from "/assets/scripts/dom.js";
import { request, state } from "/assets/scripts/state.js";
import { confirmAction, openSheet } from "../../overlays.js";
import { button, callout, keyValue, notice, pathChip, pill, sectionHead, skeleton } from "../../widgets.js";
import { titleOf } from "../../words.js";
import { createByName, fillFoot, getIt, loadStyles, pickerSection, sheetHead } from "./pwsh_theme/parts.js";
import { DOWNLOAD_PAGE, PREFIX, STATE_ADDRESS, TOOL_COMMAND, TOOL_PATH, TOOL_TOKENS, inUse, loss, obstacle, remarks } from "./windows_terminal_theme/words.js";

await loadStyles("/assets/app/styles/terminal_winterm.css");

const PICKER_LEAD = "The best way to choose a scheme is the picker in a Windows Terminal window. It puts each scheme on your real windows as you move through the names, so start it where you can see one.";
const PICKER_HINT = "The same picker, in the activity panel. The arrow keys move, and each move shows on your Windows Terminal windows. Enter keeps the scheme. Escape puts back the one you had.";

// The Windows Terminal colours sheet, for `devops config terminal windows-terminal-theme`. Small on purpose, the owner's call: colours are
// best judged on the terminal itself, and the command's picker shows each scheme on the real windows. So the sheet says what is in use,
// leads to that picker, and applies a scheme by name. It draws no previews. It is built from the same parts as the PowerShell prompt sheet.
// Off Windows, and where Windows Terminal has no settings file yet, it says so and what to do.
export function open({ activity, tools }, { preset = {} }) {
  const node = state.nodes.get(TOOL_PATH);
  const sheet = openSheet({ label: titleOf(node) });
  const standing = h("div", { class: `${PREFIX}-standing` }, skeleton(3, "row"));
  const ways = h("div", { class: `${PREFIX}-ways` });
  let found = null;
  let byName = null;
  let alive = true;
  sheet.closed.then(() => (alive = false));

  // The picker saves the file on its first move. Escape puts the scheme back, but not what saving took out of the file.
  async function startPicker() {
    if (found.comments && !(await confirmAction({ title: "Start the picker?", body: "The settings file has comments. The picker saves the file each time you move in it, and the comments are lost on the first move. Escape puts the scheme back, not the comments.", confirm: "Start the picker", tone: "danger" }))) return;
    // The sheet closes first: while it is open, the page behind it, the activity panel included, takes no keys.
    sheet.close();
    activity.start({ title: "Windows Terminal colour picker", emoji: node.icon || "🪟", arguments: TOOL_TOKENS, interactive: true, reveal: true }).catch((error) => toast(error.message));
  }

  function paint() {
    if (!found.supported) {
      standing.replaceChildren(notice({ glyph: "monitor", title: "Windows Terminal is not on this machine", body: `Windows Terminal is a terminal app for Windows. It does not run on ${state.boot.platform}, so there is nothing to set up here.` }));
      ways.replaceChildren();
      return;
    }
    if (found.settings_path === "") {
      const body = "Windows Terminal writes its settings file the first time it starts, and that file is where a scheme is saved. Start Windows Terminal once, then open this again.";
      standing.replaceChildren(notice({ glyph: "terminal", title: "Windows Terminal has no settings file yet", body, action: getIt({ prefix: PREFIX, app: "", label: "Get Windows Terminal", address: DOWNLOAD_PAGE }) }));
      ways.replaceChildren();
      return;
    }
    const [what, note] = inUse(found);
    const stuck = obstacle(found);
    standing.replaceChildren(
      h(
        "div",
        { class: `${PREFIX}-state` },
        keyValue([
          ["Windows Terminal", pill("Set up", "good")],
          ["Scheme in use", h("span", { class: `${PREFIX}-fact` }, h("strong", { text: what }), note && h("small", { text: note }))],
          ["Settings file", pathChip(found.settings_path)],
        ]),
      ),
      ...remarks(found).map((remark) => callout(remark)),
    );
    const picker = pickerSection({ prefix: PREFIX, lead: PICKER_LEAD, command: TOOL_COMMAND, label: "Start the picker here", blocked: stuck, hint: PICKER_HINT, onStart: startPicker });
    if (stuck) {
      ways.replaceChildren(picker, h("section", { class: `${PREFIX}-section` }, sectionHead("Or pick by name"), h("p", { class: `${PREFIX}-reason` }, icon("alert", 15), h("span", { text: stuck }))));
      return;
    }
    byName ??= createByName({
      prefix: PREFIX, tokens: TOOL_TOKENS, noun: "scheme", title: "Or pick by name", wanted: preset.theme,
      lead: ["Pick a scheme by name and it is saved as the one every profile starts from, without a preview."],
      question: (name) => (loss(found) === "" ? null : { title: "Replace the colour scheme?", body: loss(found), confirm: `Apply ${name}`, tone: found.comments ? "danger" : "primary" }),
      async applied(name) {
        await load();
        return [h("strong", { text: name }), " is saved. Windows Terminal windows that are open change at once."];
      },
    });
    byName.update(found.in_use === "scheme" ? found.scheme : "");
    ways.replaceChildren(picker, byName.element);
  }

  async function load() {
    let answer;
    try {
      answer = await request("GET", STATE_ADDRESS);
    } catch (error) {
      if (!alive) return;
      // A server that was running before this sheet existed has no answer for it, which only a restart brings in.
      const body = error.status === 404 ? "StackOps was updated while it was running, and this sheet needs the new version. Restart StackOps, then open this again." : error.message;
      standing.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "This didn't load", body, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: load }) }));
      return;
    }
    if (!alive) return;
    found = answer;
    paint();
  }

  sheet.body.append(sheetHead(node, "The colour scheme every Windows Terminal profile starts from."), standing, ways);
  fillFoot({ sheet, activity, tools, path: TOOL_PATH, preset });
  return load();
}
