import type * as W from "../../../../api/contracts";
import { asError, HttpError, request, state } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import type { Activity } from "../../activity";
import { h, icon, toast } from "../../../../scripts/dom";
import { openSheet } from "../../overlays";
import { button, callout, keyValue, notice, pathChip, pill, sectionHead, skeleton } from "../../widgets";
import { titleOf } from "../../words";
import { createByName, fillFoot, getIt, pickerSection, sheetHead } from "./pwsh_theme/parts";
import { OH_MY_POSH_APP, POWERSHELL_PAGE, PREFIX, STATE_ADDRESS, THEMES_PAGE, TOOL_COMMAND, TOOL_PATH, TOOL_TOKENS, inUse, obstacle, ohMyPoshPage, POWERSHELL_APP, question } from "./pwsh_theme/words";
import { olderServer } from "../../server_restart";

import "../../../styles/terminal_pwsh.css";

const PICKER_LEAD = "The best way to choose a prompt is the picker in your own terminal. It draws each theme's prompt there, in your terminal's font and colours, and puts the one you pick into your PowerShell profile.";
const PICKER_HINT = "The same picker, in the activity panel. The panel has a font of its own, so symbols that need a Nerd Font show as boxes there. Enter applies the highlighted theme. Escape leaves everything as it is.";

// The PowerShell prompt sheet, for `devops config terminal pwsh-theme`. Small on purpose, the owner's call: a prompt is best chosen in a
// terminal, where the picker draws it for real. So the sheet says what is in use, leads to that picker, and applies a theme by name for
// someone who already knows which one. It draws no previews. Where PowerShell or Oh My Posh's themes are missing it says so, and what to do.
export function open({ activity, tools }: { activity: Activity; tools: AppContext["tools"] }, { preset = {} }: { preset?: Preset }) {
  const node = state.nodes.get(TOOL_PATH)!;
  const sheet = openSheet({ label: titleOf(node) });
  const standing = h("div", { class: `${PREFIX}-standing` }, skeleton(3, "row"));
  const ways = h("div", { class: `${PREFIX}-ways` });
  let found: W.PwshThemeState;
  let byName: ReturnType<typeof createByName> | null = null;
  let alive = true;
  sheet.closed.then(() => (alive = false));

  // The sheet closes before anything starts in the activity panel: while a sheet is open, the page behind it, the panel included, takes no keys.
  function run(task: Omit<Parameters<Activity["start"]>[0], "interactive" | "reveal">) {
    sheet.close();
    activity.start({ ...task, interactive: true, reveal: true }).catch((error: Error) => toast(error.message));
  }

  function paint() {
    if (!found.installed) {
      const body = "This sets the prompt of PowerShell 7, the program named pwsh. Windows PowerShell, the older one that comes with Windows, is not enough for it. Once PowerShell 7 is installed, open this again.";
      standing.replaceChildren(notice({ glyph: "download", title: "PowerShell is not installed", body, action: getIt({ prefix: PREFIX, app: POWERSHELL_APP, label: "Install PowerShell", address: POWERSHELL_PAGE }) }));
      ways.replaceChildren();
      return;
    }
    const [what, note] = inUse(found);
    const stuck = obstacle(found);
    const getPosh = !found.oh_my_posh && getIt({ prefix: PREFIX, app: OH_MY_POSH_APP, label: "Install Oh My Posh", address: ohMyPoshPage() });
    standing.replaceChildren(
      ...[
        h(
          "div",
          { class: `${PREFIX}-state` },
          keyValue([
            ["PowerShell", h("span", { class: `${PREFIX}-fact` }, h("span", { text: `Version ${found.version}` }), pill("Installed", "good"))],
            ["Oh My Posh", pill(found.oh_my_posh ? "Installed" : "Not installed", found.oh_my_posh ? "good" : "warn")],
            ["In use now", h("span", { class: `${PREFIX}-fact` }, h("strong", { text: what }), note && h("small", { text: note }))],
            ["Profile", h("span", { class: `${PREFIX}-fact` }, pathChip(found.profile_path), !found.profile_exists && h("small", { text: "Not created yet." }))],
          ]),
        ),
        stuck && callout({ tone: "warn", ...stuck, extra: getPosh }),
        !stuck && !found.oh_my_posh && callout({ tone: "warn", title: "Oh My Posh is not installed", text: "The themes are there, but PowerShell needs the Oh My Posh program to draw them.", extra: getPosh }),
      ].filter(node => !!node),
    );
    const noPicker = stuck ? "The picker lists Oh My Posh's themes, and they were not found. The note above says what to do." : found.picker_tool ? "" : "The picker shows its list with fzf, which is not installed.";
    const picker = pickerSection({
      prefix: PREFIX, lead: PICKER_LEAD, command: TOOL_COMMAND, label: "Open the picker here", blocked: noPicker, hint: PICKER_HINT,
      extra: !stuck && !found.picker_tool && button({ label: "Install fzf", glyph: "download", onclick: () => run({ title: "Install fzf", emoji: "📦", arguments: ["devops", "software", "install", "fzf"] }) }),
      onStart: () => run({ title: "Choose a PowerShell prompt", emoji: node.icon || "💠", arguments: TOOL_TOKENS, wide: true }),
    });
    if (stuck) {
      ways.replaceChildren(picker, h("section", { class: `${PREFIX}-section` }, sectionHead("Already know the name?"), h("p", { class: `${PREFIX}-reason` }, icon("alert", 15), h("span", { text: "The names come from Oh My Posh's themes folder, so they show here once it is found." }))));
      return;
    }
    byName ??= createByName({
      prefix: PREFIX, tokens: TOOL_TOKENS, noun: "theme", title: "Already know the name?", wanted: preset.theme,
      lead: [
        "Pick a theme by name and it goes into your profile as it is, without a preview. ",
        h("a", { class: "link", href: THEMES_PAGE, target: "_blank", rel: "noopener noreferrer", title: "Opens Oh My Posh's own page of themes" }, "Oh My Posh's website shows each one", icon("external", 12)),
        ".",
      ],
      question: (name: string) => question(found, name),
      async applied(name: string) {
        await load();
        return [h("strong", { text: name }), " is in your profile. PowerShell shows it in the next window you open."];
      },
    });
    byName.update(found.in_use === "theme" ? found.theme : "");
    ways.replaceChildren(picker, byName.element);
  }

  async function load() {
    let answer;
    try {
      answer = await request<W.PwshThemeState>("GET", STATE_ADDRESS);
    } catch (cause) {
      const error = asError(cause);
      if (!alive) return;
      // A server that was running before this sheet existed has no answer for it, which only a restart brings in.
      const body = error instanceof HttpError && error.status === 404 ? olderServer() : error.message;
      standing.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "This didn't load", body, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: load }) }));
      return;
    }
    if (!alive) return;
    found = answer;
    paint();
  }

  sheet.body.append(sheetHead(node, "Oh My Posh draws PowerShell's prompt, the line your terminal shows before each command."), standing, ways);
  fillFoot({ sheet, activity, tools, path: TOOL_PATH, preset });
  return load();
}
