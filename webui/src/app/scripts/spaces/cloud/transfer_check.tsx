import { Fragment, useMemo, useState, type ReactNode } from "react";
import { asError } from "../../../../scripts/state";
import { useProbe } from "../load";
import type { AppContext, ToolOptions } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { confirmAction } from "../../overlays";
import { editFile } from "../../space_kit";
import { button } from "../../widgets";
import { checkMachine, forgetLooks, installThere, type TransferFacts } from "./transfer_api";
import { TOOLS, verdictOf } from "./transfer_words";

const STEPS = ["Reachable", "Sign-in", "StackOps"];
const STEP_GLYPHS: Record<string, string> = { good: "check", warn: "alert", bad: "close" };

type Installation = { request: object; check?: Wire.MachineCheck; failure?: string };

export function useCheck(machine: string | null, facts: TransferFacts) {
  const [attempt, retry] = useState(0);
  const [installation, setInstallation] = useState<Installation>();
  const request = useMemo(() => (machine ? { machine } : null), [machine, attempt]);
  const result = useProbe(request, 0, ({ machine }) => {
    forgetLooks(machine);
    return checkMachine(machine);
  });
  const current = installation?.request === request ? installation : undefined;
  const check = current?.check ?? result?.data;
  const failure = current?.failure || result?.error?.message || "";
  const checking = request !== null && !result;
  const installing = !!current && !current.failure && !current.check;
  const checked = useMemo(() => (check ? { check, verdict: verdictOf(check, check.machine, facts.connect_seconds) } : null), [check, facts]);

  async function install() {
    if (!machine || !request) return;
    const sure = await confirmAction({
      title: `Install StackOps on ${machine}?`,
      confirm: "Install",
      body: `It is installed over SSH for the account this machine signs in with, and uv first where that is missing. Both are downloaded from the internet on ${machine}.`,
    });
    if (!sure) return;
    setInstallation({ request });
    try {
      const check = await installThere(machine);
      setInstallation({ request, check });
    } catch (error) {
      setInstallation({ request, failure: `StackOps was not installed on ${machine}. ${asError(error).message}` });
    }
  }
  return { machine, checked, checking, installing, busy: checking || installing, failure, install, retry: () => retry(n => n + 1) };
}

export type CheckResult = ReturnType<typeof useCheck>;
type Props = Pick<AppContext, "activity" | "tools"> & { facts: TransferFacts; leave: () => void; result: CheckResult };
export function Check({ activity, tools, facts, leave, result }: Props) {
  const { machine, checked, checking, installing, busy, failure, install, retry } = result;
  if (!machine) return null;
  const found = checked?.verdict;
  const openTool = (path: string, given?: ToolOptions) => tools.open(path, given);
  const FIXES: Record<string, () => ReactNode> = {
    again: () => button({ label: "Check again", glyph: "refresh", small: true, onclick: retry }),
    install: () => button({ label: `Install StackOps on ${machine}`, glyph: "download", small: true, tone: "primary", onclick: () => install() }),
    key: () =>
      button({
        label: `Put this machine's key on ${machine}`,
        glyph: "key",
        small: true,
        title: "Opens “Add an SSH key”, set to put this machine's public key on that one. It asks for the password there one last time.",
        onclick: () => openTool(TOOLS.addKey, { plain: true, preset: { remote: machine } }),
      }),
    settings: () =>
      button({
        label: "Open the SSH settings",
        glyph: "pencil",
        small: true,
        title: `Opens ${facts.settings_file} in a text editor in the Activity panel`,
        onclick: () => (leave(), editFile(activity, { title: "the SSH settings", kind: "file", path: facts.settings_file })),
      }),
    // Either machine can start a transfer. Started from the other one, it is this machine that has to accept SSH, and these two tools are about that.
    reverse: () => (
      <div className="cloud-transfer-reverse">
        <span>{`Or start it from ${machine}, with this machine as the other end. Then this machine has to accept SSH:`}</span>
        {button({ label: "Set up SSH access", glyph: "key", small: true, onclick: () => openTool(TOOLS.setup) })}
        {button({ label: "Diagnose SSH", glyph: "wrench", small: true, onclick: () => openTool(TOOLS.debug) })}
      </div>
    ),
  };

  const tones = checking ? ["busy", "idle", "idle"] : (found?.steps ?? ["idle", "idle", "idle"]);
  const tone = busy ? "busy" : failure ? "bad" : (found?.tone ?? "");
  const words = checking
    ? `Signing in to ${machine} to see whether it answers`
    : installing
      ? `Installing StackOps on ${machine} over SSH. This can take a few minutes.`
      : failure || found?.text || "";
  const fixes = busy ? [] : failure ? ["again"] : (found?.fixes ?? []).filter(fix => FIXES[fix]);
  return (
    <div className={"cloud-transfer-check " + tone} role="status">
      <div className="cloud-transfer-check-top">
        <ol className="cloud-transfer-track">
          {STEPS.map((label, index) => (
            <li key={label} className={tones[index]}>
              <i>{tones[index] === "busy" ? <b className="ring" /> : STEP_GLYPHS[tones[index]] && icon(STEP_GLYPHS[tones[index]], 11)}</i>
              <span>{label}</span>
            </li>
          ))}
        </ol>
        <span className="cloud-transfer-check-brief">{!busy && !failure && found?.brief}</span>
      </div>
      {words && <p className="cloud-transfer-check-words">{words}</p>}
      {fixes.length > 0 && (
        <div className="cloud-transfer-fixes">
          {fixes.map(fix => (
            <Fragment key={fix}>{FIXES[fix]()}</Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
