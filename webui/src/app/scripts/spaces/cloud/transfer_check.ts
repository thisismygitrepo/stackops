import type { AppContext, ToolOptions } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { confirmAction } from "../../overlays";
import { editFile } from "../../space_kit";
import { button } from "../../widgets";
import { checkMachine, forgetLooks, installThere, type TransferFacts } from "./transfer_api";
import { TOOLS, verdictOf } from "./transfer_words";

const STEPS = ["Reachable", "Sign-in", "StackOps"];
const STEP_GLYPHS: Record<string, string> = { good: "check", warn: "alert", bad: "close" };

// The look at the other machine before anything is sent, under that machine's name: three steps with a mark each, one sentence that says how
// it went, and the ways out of what went wrong. It runs as soon as a machine is picked. `facts()` is what the server said of this machine
// (where the SSH settings are, how long a machine gets to answer), `leave()` puts the sheet away for a way out that needs the Activity panel,
// and `onChange()` hears every change of state.
export function createCheck({ activity, tools, facts, leave, onChange }: Pick<AppContext, "activity" | "tools"> & { facts: () => TransferFacts; leave: () => void; onChange: () => void }) {
  let machine: string | null = null;
  let check: Wire.MachineCheck | null = null;
  let doing = "";
  let failure = "";
  let ticket = 0;
  const track = h("ol", { class: "cloud-transfer-track" });
  const brief = h("span", { class: "cloud-transfer-check-brief" });
  const words = h("p", { class: "cloud-transfer-check-words" });
  const fixes = h("div", { class: "cloud-transfer-fixes" });
  const element = h("div", { class: "cloud-transfer-check", hidden: true, role: "status" }, h("div", { class: "cloud-transfer-check-top" }, track, brief), words, fixes);

  const verdict = () => (check ? verdictOf(check, check.machine, facts().connect_seconds) : null);
  const openTool = (path: string, given?: ToolOptions) => tools.open(path, given);
  const FIXES: Record<string, () => HTMLElement> = {
    again: () => button({ label: "Check again", glyph: "refresh", small: true, onclick: () => run(machine) }),
    install: () => button({ label: `Install StackOps on ${machine}`, glyph: "download", small: true, tone: "primary", onclick: () => install() }),
    key: () => button({ label: `Put this machine's key on ${machine}`, glyph: "key", small: true, title: "Opens “Add an SSH key”, set to put this machine's public key on that one. It asks for the password there one last time.", onclick: () => openTool(TOOLS.addKey, { plain: true, preset: { remote: machine! } }) }),
    settings: () => button({ label: "Open the SSH settings", glyph: "pencil", small: true, title: `Opens ${facts().settings_file} in a text editor in the Activity panel`, onclick: () => (leave(), editFile(activity, { title: "the SSH settings", kind: "file", path: facts().settings_file })) }),
    // Either machine can start a transfer. Started from the other one, it is this machine that has to accept SSH, and these two tools are about that.
    reverse: () =>
      h(
        "div",
        { class: "cloud-transfer-reverse" },
        h("span", { text: `Or start it from ${machine}, with this machine as the other end. Then this machine has to accept SSH:` }),
        button({ label: "Set up SSH access", glyph: "key", small: true, onclick: () => openTool(TOOLS.setup) }),
        button({ label: "Diagnose SSH", glyph: "wrench", small: true, onclick: () => openTool(TOOLS.debug) }),
      ),
  };

  function paint() {
    element.hidden = machine === null;
    if (machine === null) return;
    const found = verdict();
    const tones = doing === "check" ? ["busy", "idle", "idle"] : (found?.steps ?? ["idle", "idle", "idle"]);
    const tone = doing ? "busy" : failure ? "bad" : (found?.tone ?? "");
    element.className = `cloud-transfer-check ${tone}`;
    track.replaceChildren(...STEPS.map((label, index) => h("li", { class: tones[index] }, h("i", {}, tones[index] === "busy" ? h("b", { class: "ring" }) : STEP_GLYPHS[tones[index]] && icon(STEP_GLYPHS[tones[index]], 11)), h("span", { text: label }))));
    brief.textContent = doing || failure ? "" : (found?.brief ?? "");
    words.textContent = doing === "check" ? `Signing in to ${machine} to see whether it answers` : doing === "install" ? `Installing StackOps on ${machine} over SSH. This can take a few minutes.` : failure || found?.text || "";
    fixes.replaceChildren(...(doing ? [] : failure ? [FIXES.again()] : (found?.fixes ?? []).filter((fix) => FIXES[fix]).map((fix) => FIXES[fix]())));
    words.hidden = words.textContent === "";
    fixes.hidden = fixes.childElementCount === 0;
  }

  async function ask(what: "install" | "check", request: () => Promise<Wire.MachineCheck>) {
    const mine = (ticket += 1);
    doing = what;
    failure = "";
    paint();
    onChange();
    try {
      const answer = await request();
      if (mine !== ticket) return;
      check = answer;
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (mine !== ticket) return;
      failure = what === "install" ? `StackOps was not installed on ${machine}. ${error.message}` : error.message;
    }
    doing = "";
    paint();
    onChange();
  }

  function run(name: string | null) {
    if (name !== machine) check = null;
    machine = name;
    if (machine === null) {
      ticket += 1;
      doing = "";
      return paint();
    }
    forgetLooks(machine);
    return ask("check", () => checkMachine(machine!));
  }

  async function install() {
    const selected = machine;
    if (!selected) return;
    const sure = await confirmAction({
      title: `Install StackOps on ${machine}?`, confirm: "Install",
      body: `It is installed over SSH for the account this machine signs in with, and uv first where that is missing. Both are downloaded from the internet on ${machine}.`,
    });
    if (sure && selected === machine) await ask("install", () => installThere(selected));
  }

  return {
    element, run,
    // What is known of the machine: null while nothing is, else the server's answer with what it means for the transfer.
    read: () => (doing === "check" || !check ? null : { check, verdict: verdict()! }),
    busy: () => doing !== "",
  };
}
