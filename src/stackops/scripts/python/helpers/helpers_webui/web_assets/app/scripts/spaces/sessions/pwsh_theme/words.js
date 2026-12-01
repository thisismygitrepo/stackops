import { tildify } from "/assets/scripts/dom.js";
import { state as app } from "/assets/scripts/state.js";

export const TOOL_PATH = "devops config terminal pwsh-theme";
export const TOOL_TOKENS = TOOL_PATH.split(" ");
export const TOOL_COMMAND = `stackops ${TOOL_PATH}`;
export const STATE_ADDRESS = "/api/terminal/pwsh-theme";
export const PREFIX = "sessions-pwsh";
export const THEMES_PAGE = "https://ohmyposh.dev/docs/themes";
export const POWERSHELL_PAGE = "https://learn.microsoft.com/powershell/scripting/install/installing-powershell";
// The names the app catalog knows the two programs by. PowerShell has one entry for Windows and another for macOS and Linux.
export const OH_MY_POSH_APP = "oh-my-posh";
export const powershellApp = () => (app.boot.platform === "Windows" ? "powershellWinget" : "powershellGithub");
export const ohMyPoshPage = () => `https://ohmyposh.dev/docs/installation/${{ Windows: "windows", macOS: "macos" }[app.boot.platform] ?? "linux"}`;

const shown = (path) => tildify(path, app.boot.home);

// What the profile says about the prompt now, and a line under it. `found` is the server's answer.
export function inUse(found) {
  if (found.in_use === "theme") return [found.theme, ""];
  if (found.in_use === "builtin") return ["Oh My Posh's own look", "Your profile loads Oh My Posh without naming a theme."];
  if (found.in_use === "own") return ["A settings file of your own", shown(found.settings_file)];
  if (found.in_use === "unreadable") return ["Not known", `Your profile could not be read. ${found.problem}`];
  return ["Oh My Posh is not loaded", found.profile_exists ? "Your profile has no Oh My Posh line. Picking a theme adds one." : "Your profile does not exist yet. Picking a theme creates it."];
}

// Why the themes cannot be listed or picked on this machine, as a remark with its way forward. Nothing when they can.
export function obstacle(found) {
  if (found.themes_found) return null;
  const variable = "the variable POSH_THEMES_PATH";
  if (found.themes_folder !== "") {
    const way = found.oh_my_posh ? `Oh My Posh is installed, so its themes are in another folder. Set ${variable} to that folder, start StackOps again and open this once more.` : "Oh My Posh, which brings the themes, is not installed.";
    return { title: "Oh My Posh's themes are not where the command looks", text: `It looks in ${shown(found.themes_folder)}, and that folder is not there. ${way}` };
  }
  const way = found.oh_my_posh
    ? "Set it to Oh My Posh's themes folder, start StackOps again and open this once more."
    : "Install Oh My Posh first. If the themes still do not show, set the variable to its themes folder and start StackOps again.";
  return { title: "Oh My Posh's themes were not found", text: `The command looks in the folder that ${variable} names, and StackOps was started without it. ${way}` };
}

// What to ask before a theme is applied by name: only when the profile's line would lose something a second pick does not bring back.
export function question(found, name) {
  if (found.in_use === "own") {
    const body = `Your profile loads Oh My Posh with a settings file of your own, ${shown(found.settings_file)}. Picking a theme points the profile at the theme instead. Your file stays where it is, and going back to it means editing the profile.`;
    return { title: `Use ${name}?`, body, confirm: "Use the theme" };
  }
  if (found.in_use === "unreadable") {
    return { title: `Use ${name}?`, body: `Your profile could not be read here, so what it holds is not known. Picking a theme writes the whole profile again. ${found.problem}`, confirm: "Write the profile", tone: "danger" };
  }
  return null;
}
