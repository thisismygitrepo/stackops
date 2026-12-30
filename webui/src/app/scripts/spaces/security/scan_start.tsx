import { useState } from "react";
import { PathField } from "../../path_picker/field";
import type { InstalledAppView, ScanOverviewRunSummary } from "../../../../api/contracts";
import { toast } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { LOGIN_PLACE } from "../../agent_places";
import { query } from "../../data";
import { confirmAction, showDialog } from "../../overlays";
import type { AppContext } from "../../context";
import { button } from "../../widgets";
import { plural } from "../../words";
import { SCAN_COMMAND, STATUS_QUERY } from "./words";

export type ScanStarter = ReturnType<typeof createScanStarter>;
export type ScanStatus = {
  accounts: { count: number; problem: string | null };
  apps: InstalledAppView[];
  latest_run: ScanOverviewRunSummary | null;
};

const WHAT_HAPPENS =
  "Each file's fingerprint is looked up on VirusTotal. A file it has never seen is uploaded there for analysis, and VirusTotal shares uploaded files with its security partners.";
const PACE = " Lookups are spaced out to stay within the account limits, so this takes a while.";
const KEY_ENTRY = "A scan needs a login named virusTotal in your secrets, with an account name and one secret holding API_KEY.";

// Every scan from this page starts behind a yes: it sends file fingerprints, and sometimes the files themselves, to VirusTotal.
// Not strictly complete: the scanner splits app names on commas, so an app with a comma in its name cannot be picked out here.
export function createScanStarter({ activity }: AppContext) {
  async function start(title: string, body: string, scanArguments: string[]) {
    const { json } = await query<ScanStatus>(STATUS_QUERY);
    if (!json) throw new Error("VirusTotal account details could not be read.");
    const { accounts } = json;
    if (accounts.problem) {
      const add = await confirmAction({ title: "Scans cannot run yet", body: `${accounts.problem} ${KEY_ENTRY}`, confirm: "Add a VirusTotal key" });
      if (add) addKey();
      return;
    }
    const ask = agentButton(
      activity,
      { title, commands: [SCAN_COMMAND.join(" ")], notes: [body], ideas: ["What gets sent to VirusTotal, and what does it use up?"] },
      { small: true },
    );
    if (!(await confirmAction({ title: `${title}?`, body, confirm: "Start the scan", ask }))) return;
    await activity.start({ title, emoji: "🦠", arguments: [...SCAN_COMMAND, ...scanArguments], interactive: true, reveal: true });
  }
  const guarded = (...parameters: Parameters<typeof start>) => start(...parameters).catch(error => toast(error.message));

  // The Vault page's form, started as the login a scan looks for: what is left to fill in is the account and the key itself.
  const addKey = () =>
    import("../vault/login_editor")
      .then(({ addLogin }) =>
        addLogin({
          preset: { name: "virusTotal", secrets: [{ name: "api-key", values: [{ key: "API_KEY", json: false }] }] },
          title: "Add a VirusTotal key",
          ask: agentButton(activity, LOGIN_PLACE, { small: true }),
          onSaved: undefined,
        }),
      )
      .catch(error => toast(error.message));
  const apps = (names: string[]) =>
    guarded(names.length === 1 ? `Scan ${names[0]}` : `Scan ${plural(names.length, "app")}`, `${WHAT_HAPPENS}${names.length > 4 ? PACE : ""}`, [
      names.join(","),
    ]);
  const everything = () => guarded("Scan every installed app", `${WHAT_HAPPENS}${PACE}`, ["--all"]);
  const path = (file: string) => guarded(`Scan ${file.split(/[\\/]/).at(-1)}`, WHAT_HAPPENS, ["--path", file]);

  const file = () => showDialog({ label: "Scan a file", size: "small" }, close => <FilePicker activity={activity} close={close} scan={path} />);
  return { apps, everything, path, file, addKey, keyEntry: KEY_ENTRY };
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
        {button({ label: "Scan this file", glyph: "shield", tone: "primary", onclick: () => go(chosen) })}
      </div>
    </>
  );
}
