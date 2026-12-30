import type * as W from "../../../../../api/contracts";
import { plural } from "../../../words";

export const TOOL_PATH = "devops config terminal windows-terminal-theme";
export const TOOL_TOKENS = TOOL_PATH.split(" ");
export const TOOL_COMMAND = `stackops ${TOOL_PATH}`;
export const STATE_ADDRESS = "/api/terminal/windows-terminal-theme";
export const PREFIX = "sessions-winterm";
export const DOWNLOAD_PAGE = "https://aka.ms/terminal";

// What the settings file says about the scheme every profile starts from, and a line under it. `found` is the server's answer.
export function inUse(found: W.WindowsTerminalState) {
  if (found.in_use === "scheme") return [found.scheme, found.listed ? "" : "It is not one of the schemes the settings file describes, so it is not in the list below."];
  if (found.in_use === "pair") return [`${found.light} in light mode and ${found.dark} in dark mode`, "Windows Terminal follows the system's appearance."];
  if (found.in_use === "unknown") return ["Not known", ""];
  return ["None set", "Each profile uses its own colours, or the ones Windows Terminal starts with."];
}

// Why neither the picker nor a pick by name can work as things stand. Empty when they can.
export function obstacle(found: W.WindowsTerminalState) {
  if (!found.shell) return "The command runs through PowerShell, and no PowerShell was found on this machine.";
  if (found.in_use !== "unknown" && found.schemes === 0) return "The settings file describes no colour schemes, so there is nothing to choose from. The note above says what to do.";
  return "";
}

// What a new scheme takes away that this tool cannot put back, as sentences for the question asked first. Empty when one more pick undoes it.
export function loss(found: W.WindowsTerminalState) {
  return [
    found.in_use === "pair" && `Windows Terminal follows the system here, with ${found.light} in light mode and ${found.dark} in dark mode. A scheme from here replaces the pair with one scheme for both, and going back means setting the pair in Windows Terminal again.`,
    found.in_use === "scheme" && !found.listed && `Windows Terminal uses ${found.scheme} now, which is not in this tool's list. Going back to it means setting it in Windows Terminal yourself.`,
    found.comments && "The settings file has comments. Saving writes the whole file again, and the comments are lost.",
  ].filter(Boolean).join(" ");
}

// What stands in the way or is worth knowing first, each as a remark. `tone` is empty for one that is only worth knowing.
export function remarks(found: W.WindowsTerminalState) {
  const own = found.own_profiles;
  return [
    !found.shell && { tone: "bad", title: "PowerShell was not found", text: "The command runs its work through PowerShell. Neither PowerShell 7 nor Windows PowerShell is on the search path StackOps was started with." },
    found.in_use === "unknown" && { tone: "bad", title: "The settings file could not be read here", text: `${found.problem} So what is in use is not known. Windows Terminal says what is wrong with the file when it starts.` },
    found.in_use !== "unknown" && found.schemes === 0 && {
      tone: "warn", title: "The settings file describes no colour schemes",
      text: "This tool chooses from the schemes the settings file itself describes. The ones built into Windows Terminal are not in the file, so there is nothing to pick yet. Add a scheme in Windows Terminal's settings, on its Color schemes page, then open this again.",
    },
    found.comments && { tone: "warn", title: "Saving drops the comments in the settings file", text: "The file has comments. A scheme chosen here is saved by writing the whole file again, and the comments do not come through that." },
    own > 0 && {
      tone: "", title: `${plural(own, "profile")} ${own === 1 ? "sets a scheme of its own" : "set a scheme of their own"}`,
      text: `The scheme chosen here is the one every profile starts from. ${own === 1 ? "That profile keeps its own" : "Those profiles keep their own"}.`,
    },
  ].filter(item => item !== false);
}
