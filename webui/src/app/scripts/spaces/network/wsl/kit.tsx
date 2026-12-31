import { useState, type ReactNode, type Ref } from "react";
import type { Activity } from "../../../activity";
import type { AppContext } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import "../../../../styles/network_tools.css";
import { icon, toast } from "../../../../../scripts/dom";
import { button, copyChip, pill } from "../../../widgets";
import { cardHead } from "../kit";
export type WslCard = Pick<AppContext, "activity"> & { overview: Wire.WslOverview; ref: Ref<HTMLElement> };

// What the three cards of the Windows and WSL page share: where their routes and commands are, their stylesheet, and the parts each card
// is built from.
export const TOOLS_API = "/api/network/tools";
export const WSL_HASH = "#/network/wsl";
export const WSL_PATHS = {
  bind: "devops network device bind-wsl-port",
  open: "devops network device open-wsl-port",
  link: "devops network device link-wsl-windows",
};

// Where each side's tool has to be started from, for someone on the other side. The command line is the tool itself, so it works there
// without this page.
const ELSEWHERE: Record<keyof typeof RUNS_ON, Partial<Record<Wire.Side, string>>> = {
  wsl: {
    wsl: "",
    windows: "This one runs inside WSL, because it asks WSL for its own address. In a WSL terminal:",
    linux: "This is Linux without Windows around it, so there is no Windows to pass a port on.",
    macos: "This is macOS. The tool is for a Windows machine with WSL on it.",
  },
  windows: {
    windows: "",
    wsl: "This one runs on the Windows side, because only Windows can change its firewall. In a PowerShell started as Administrator:",
    linux: "This is Linux without Windows around it, so there is no Windows firewall to open.",
    macos: "This is macOS. The tool is for a Windows machine with WSL on it.",
  },
  either: {
    windows: "",
    wsl: "",
    linux: "This is Linux without Windows around it, so there is no second home folder to link.",
    macos: "This is macOS. The tool is for a Windows machine with WSL on it.",
  },
};
const RUNS_ON = { wsl: "Runs inside WSL", windows: "Runs on Windows", either: "Runs on either side" };

// Why a tool cannot run on this side, or "" when it can. `other` stands in for a system that is none of the four.
export const blockedHere = (needs: keyof typeof RUNS_ON, side: Wire.Side) =>
  ELSEWHERE[needs][side] ?? "This system is neither Windows nor WSL, which is all the tool works on.";

type FrameProps = {
  title: string;
  needs: keyof typeof RUNS_ON;
  about: string;
  side: Wire.Side;
  children: ReactNode;
  notes: ReactNode;
  outcome: ReactNode;
  onRun: () => void;
  label: string;
  disabled: boolean;
  glyph: string;
  quiet?: boolean;
  settled?: boolean;
  ref: Ref<HTMLElement>;
};

// A tool that runs on the other side has no button here: its note holds the line to run there. Nor has one whose job is already done
// (`settled`). `quiet` is for the small job among the three, whose button never takes the lead.
export function ToolFrame({ title, needs, about, side, children, notes, outcome, onRun, label, disabled, glyph, quiet, settled, ref }: FrameProps) {
  const elsewhere = blockedHere(needs, side) !== "";
  return (
    <section className="network-card network-wsl-tool" ref={ref}>
      {cardHead(title, <span className="spacer" />, pill(RUNS_ON[needs], elsewhere ? "" : "accent"))}
      <p className="network-setup-lede">{about}</p>
      <div className="network-wsl-body">{children}</div>
      {outcome}
      <div className="network-notes">{notes}</div>
      {!elsewhere && !settled && (
        <div className="network-card-actions">
          <button className={disabled || quiet ? "btn plain" : "btn primary"} type="button" onClick={onRun} disabled={disabled}>
            {icon(glyph, 16)}
            <span>{label}</span>
          </button>
        </div>
      )}
    </section>
  );
}

export const elsewhereNote = (why: string, command: string | false) => (
  <p className="network-reason">
    {icon("info", 14)}
    <span>{why}</span>
    {command && copyChip(command)}
  </p>
);

export function verdictLine(tone: string, glyph: string, text: string) {
  return (
    <p className={"network-wsl-verdict " + tone}>
      {icon(glyph, 14)}
      <span>{text}</span>
    </p>
  );
}

export function useTool(activity: Activity) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ id: string; fine: boolean; message: string }>();
  async function runTool({
    title,
    emoji,
    runArguments,
    good,
    bad,
  }: {
    title: string;
    emoji: string;
    runArguments: string[];
    good: string;
    bad: string;
  }) {
    setBusy(true);
    setResult(undefined);
    try {
      const task = await activity.start({ title, emoji, arguments: runArguments, interactive: false, reveal: true });
      const fine = (await task.done).exit_code === 0;
      setResult({ id: task.id, fine, message: fine ? good : bad });
      return fine;
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const outcome = result && (
    <p className={"network-warp-outcome " + (result.fine ? "good" : "bad")}>
      {icon(result.fine ? "check" : "alert", 16)}
      <span>{result.message}</span>
      {button({ label: "Show the run", small: true, tone: "ghost", onclick: () => activity.reveal(result.id) })}
    </p>
  );
  return { busy, outcome, runTool };
}
