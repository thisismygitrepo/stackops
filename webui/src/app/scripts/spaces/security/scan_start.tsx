import { useState, type ReactNode } from "react";
import { PathField } from "../../path_picker/field";
import type { CloudState, InstalledAppView, ScanOverviewRunSummary } from "../../../../api/contracts";
import { Icon, toast } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { LOGIN_PLACE } from "../../agent_places";
import { query } from "../../data";
import { confirmAction, showDialog } from "../../overlays";
import type { AppContext } from "../../context";
import { button } from "../../widgets";
import { plural } from "../../words";
import { readCloud } from "./tools_api";
import { SCAN_COMMAND, STATUS_QUERY } from "./words";

export type ScanStarter = ReturnType<typeof createScanStarter>;
export type ScanStatus = {
  accounts: { count: number; problem: string | null };
  apps: InstalledAppView[];
  latest_run: ScanOverviewRunSummary | null;
};

// What is asked before a scan starts. `files` is how many are checked, `long` says it takes minutes, and `keep` is whether the switch that
// keeps a cloud copy of each file starts on; `copies` leaves that switch out for a scan whose files are not apps.
type Plan = { title: string; files: number; arguments: string[]; long: boolean; copies: boolean; keep: boolean };
type Wish = { keep?: boolean };

const WHAT_HAPPENS =
  "Each file's fingerprint is looked up on VirusTotal. A file it has never seen is uploaded there for analysis, and VirusTotal shares uploaded files with its security partners.";
const NO_KEY = /^No VirusTotal API keys/;
const LONG_FROM = 5;

// Every scan from this page starts behind a yes: it sends file fingerprints, and sometimes the files themselves, to VirusTotal.
// Not strictly complete: the scanner splits app names on commas, so an app with a comma in its name cannot be picked out here.
export function createScanStarter({ activity }: AppContext) {
  async function start(plan: (status: ScanStatus) => Plan) {
    const { json } = await query<ScanStatus>(STATUS_QUERY);
    if (!json) throw new Error("The VirusTotal key could not be checked. Try again.");
    const { problem } = json.accounts;
    if (problem) {
      if (NO_KEY.test(problem)) {
        const body = "A free key from virustotal.com lets StackOps ask VirusTotal about your files. Add it to your vault, then start the scan.";
        if (await confirmAction({ title: "Scans need a VirusTotal key", body, confirm: "Add a VirusTotal key" })) addKey();
      } else {
        const body = `A scan needs a login named virusTotal with an account name and one key. ${problem}`;
        if (await confirmAction({ title: "The VirusTotal key cannot be used", body, confirm: "Open the vault" })) location.hash = "#/vault";
      }
      return;
    }
    const asked = plan(json);
    const cloud = asked.copies ? await readCloud().catch(() => undefined) : undefined;
    const ask = agentButton(
      activity,
      { title: asked.title, commands: [SCAN_COMMAND.join(" ")], notes: [WHAT_HAPPENS], ideas: ["What gets sent to VirusTotal, and what does it use up?"] },
      { small: true },
    );
    const answer = await showDialog<Wish>({ label: asked.title, size: "small scan-confirm" }, close => (
      <ScanConfirm plan={asked} cloud={cloud} ask={ask} close={close} />
    ));
    if (!answer) return;
    const runArguments = [...SCAN_COMMAND, ...asked.arguments, ...(answer.keep ? ["--upload"] : [])];
    await activity.start({ title: asked.title, emoji: "🦠", arguments: runArguments, interactive: true, reveal: true });
  }
  const guarded = (plan: Parameters<typeof start>[0]) => start(plan).catch(error => toast(error.message));

  // The Vault page's form, started as the login a scan looks for: what is left to fill in is the key itself.
  const addKey = () =>
    import("../vault/login_editor")
      .then(({ addLogin }) =>
        addLogin({
          preset: { name: "virusTotal", accountName: "main", secrets: [{ name: "api-key", values: [{ key: "API_KEY", json: false }] }] },
          title: "Add a VirusTotal key",
          ask: agentButton(activity, LOGIN_PLACE, { small: true }),
          onSaved: undefined,
        }),
      )
      .catch(error => toast(error.message));
  const apps = (names: string[], { keep = false }: Wish = {}) =>
    guarded(() => ({
      title: names.length === 1 ? `Scan ${names[0]}` : `Scan ${plural(names.length, "app")}`,
      files: names.length,
      arguments: [names.join(",")],
      long: names.length >= LONG_FROM,
      copies: true,
      keep,
    }));
  const everything = ({ keep = false }: Wish = {}) =>
    guarded(status => ({
      title: status.apps.length > 1 ? `Scan all ${status.apps.length} apps` : "Scan every installed app",
      files: status.apps.length,
      arguments: ["--all"],
      long: status.apps.length >= LONG_FROM,
      copies: true,
      keep,
    }));
  const path = (file: string) =>
    guarded(() => ({ title: `Scan ${file.split(/[\\/]/).at(-1)}`, files: 1, arguments: ["--path", file], long: false, copies: false, keep: false }));

  const file = () => showDialog({ label: "Scan a file", size: "small" }, close => <FilePicker activity={activity} close={close} scan={path} />);
  return { apps, everything, path, file, addKey };
}

// The yes before a scan, as three short lines on what leaves this machine and where it goes, then the one button that starts it.
function ScanConfirm({ plan, cloud, ask, close }: { plan: Plan; cloud?: CloudState; ask: ReactNode; close(wish?: Wish): void }) {
  const offered = plan.copies && cloud && !cloud.problem;
  const [keep, setKeep] = useState(plan.keep && Boolean(offered));
  const lines: [glyph: string, title: string, body: string][] = [
    [
      "search",
      "Looked up on VirusTotal",
      `${plan.files === 1 ? "The file's fingerprint" : `The fingerprint of each of the ${plan.files} files`}: a short code worked out from the file, not the file itself.`,
    ],
    ["external", "Uploaded to VirusTotal", "Only a file VirusTotal has never seen. It shares uploaded files with its security partners."],
  ];
  if (plan.long) lines.push(["clock", "Takes a while", "Lookups are spaced out to stay within what the account allows."]);
  return (
    <>
      <h2>{plan.title}?</h2>
      <ul className="scan-sends">
        {lines.map(([glyph, title, body]) => (
          <li key={title}>
            <Icon name={glyph} size={15} />
            <div>
              <strong>{title}</strong>
              <span>{body}</span>
            </div>
          </li>
        ))}
      </ul>
      {offered ? (
        <button className="toggle-row" type="button" role="switch" aria-checked={keep} onClick={() => setKeep(!keep)}>
          <span>
            <strong>Keep a copy in {cloud.name}</strong>
            <span>
              Each checked file is also uploaded to your own cloud storage, with a link anyone who has it can open. A clean app can then be
              installed from this scan later.
            </span>
          </span>
          <i className="switch" />
        </button>
      ) : (
        plan.keep && <p className="scan-sends-note">No cloud storage is set up, so this scan cannot keep copies to install from.</p>
      )}
      <div className="dialog-actions">
        {ask}
        {button({ label: "Cancel", onclick: () => close() })}
        {button({ label: "Start the scan", glyph: "shield", tone: "primary", onclick: () => close({ keep }) })}
      </div>
    </>
  );
}

function FilePicker({ activity, close, scan }: { activity: AppContext["activity"]; close(): void; scan(path: string): void }) {
  const [chosen, setChosen] = useState("");
  const go = (value: string) => {
    const typed = value.trim().replace(/^~(?=\/|$)/, state.boot.home);
    if (!typed) return;
    close();
    scan(typed);
  };
  return (
    <>
      <h2>Scan a file</h2>
      <p>Check any file on this machine, such as a download you are not sure about.</p>
      <PathField
        label="File to scan"
        kind="file"
        purpose="scan-file"
        placeholder="Type a file's path"
        emptyText="No such file"
        places
        dropZone
        autoFocus
        value={chosen}
        onInput={setChosen}
        onPick={path => {
          setChosen(path);
          if (!/[\\/]$/.test(path)) go(path);
        }}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.defaultPrevented) go(chosen);
        }}
      />
      <div className="dialog-actions">
        {agentButton(activity, { title: "Scan a file", commands: [SCAN_COMMAND.join(" ")], notes: [WHAT_HAPPENS] }, { small: true })}
        {button({ label: "Cancel", onclick: close })}
        {button({ label: "Scan this file", glyph: "shield", tone: "primary", disabled: !chosen.trim(), onclick: () => go(chosen) })}
      </div>
    </>
  );
}
