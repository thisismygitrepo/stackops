import type { Activity } from "../../../activity";
import type { AppContext } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import "../../../../styles/network_tools.css";
import { h, icon, toast } from "../../../../../scripts/dom";
import { button, copyChip, pill } from "../../../widgets";
import { card, cardHead } from "../kit";
export type WslCard = Pick<AppContext, "activity" | "tools"> & { reload: (user?: string) => void };

// What the three cards of the Windows and WSL page share: where their routes and commands are, their stylesheet, and the parts each card
// is built from.
export const TOOLS_API = "/api/network/tools";
export const WSL_HASH = "#/network/wsl";
export const WSL_PATHS = { bind: "devops network device bind-wsl-port", open: "devops network device open-wsl-port", link: "devops network device link-wsl-windows" };

// Where each side's tool has to be started from, for someone on the other side. The command line is the tool itself, so it works there
// without this page.
const ELSEWHERE: Record<keyof typeof RUNS_ON, Partial<Record<Wire.Side, string>>> = {
  wsl: { wsl: "", windows: "This one runs inside WSL, because it asks WSL for its own address. In a WSL terminal:", linux: "This is Linux without Windows around it, so there is no Windows to pass a port on.", macos: "This is macOS. The tool is for a Windows machine with WSL on it." },
  windows: { windows: "", wsl: "This one runs on the Windows side, because only Windows can change its firewall. In a PowerShell started as Administrator:", linux: "This is Linux without Windows around it, so there is no Windows firewall to open.", macos: "This is macOS. The tool is for a Windows machine with WSL on it." },
  either: { windows: "", wsl: "", linux: "This is Linux without Windows around it, so there is no second home folder to link.", macos: "This is macOS. The tool is for a Windows machine with WSL on it." },
};
const RUNS_ON = { wsl: "Runs inside WSL", windows: "Runs on Windows", either: "Runs on either side" };

// Why a tool cannot run on this side, or "" when it can. `other` stands in for a system that is none of the four.
export const blockedHere = (needs: keyof typeof RUNS_ON, side: Wire.Side) => ELSEWHERE[needs][side] ?? "This system is neither Windows nor WSL, which is all the tool works on.";

// The frame of one tool: its name, the side it runs on, what it does in a sentence, and places for its state, its input, its notes and
// its buttons. `allOptions` opens the command's own form.
export function toolFrame({ title, needs, about, tools, path }: { title: string; needs: keyof typeof RUNS_ON; about: string; tools: AppContext["tools"]; path: string }) {
  const body = h("div", { class: "network-wsl-body" });
  const notes = h("div", { class: "network-notes" });
  const outcome = h("div");
  const actions = h("div", { class: "network-card-actions" }, button({ label: "All options", glyph: "sliders", title: "The command's own form", onclick: () => tools.open(path, { plain: true }) }));
  const side = h("span");
  const element = card({ class: "network-wsl-tool" }, cardHead(title, h("span", { class: "spacer" }), side), h("p", { class: "network-setup-lede", text: about }), body, outcome, notes, actions);
  return {
    element, body, notes, outcome, actions,
    // The side pill turns grey when this is the wrong side for the tool.
    setSide: (here: Wire.Side) => side.replaceChildren(pill(RUNS_ON[needs], blockedHere(needs, here) === "" ? "accent" : "")),
  };
}

// The way forward for a tool that has to be started on the other side: why, and the command to run there.
export const elsewhereNote = (why: string, command: string | false) => h("p", { class: "network-reason" }, icon("info", 14), h("span", { text: why }), command && copyChip(command));

// How a typed value stands, as one line under its box.
export function verdictLine() {
  const element = h("p", { class: "network-wsl-verdict" });
  return { element, set: (tone: string, glyph: string, text: string) => (element.className = `network-wsl-verdict ${tone}`) && element.replaceChildren(icon(glyph, 14), h("span", { text })) };
}

// Runs one of the tools as a task to watch and says under the card how it ended. None of the three asks for anything while it runs.
export async function runTool({ activity, frame, title, emoji, runArguments, good, bad }: { activity: Activity; frame: ReturnType<typeof toolFrame>; title: string; emoji: string; runArguments: string[]; good: string; bad: string }) {
  try {
    const task = await activity.start({ title, emoji, arguments: runArguments, interactive: false, reveal: true });
    const ended = await task.done;
    const fine = ended.exit_code === 0;
    frame.outcome.replaceChildren(h("p", { class: `network-warp-outcome ${fine ? "good" : "bad"}` }, icon(fine ? "check" : "alert", 16), h("span", { text: fine ? good : bad }), button({ label: "Show the run", small: true, tone: "ghost", onclick: () => activity.reveal(task.id) })));
    return fine;
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    toast(error.message);
    return false;
  }
}
