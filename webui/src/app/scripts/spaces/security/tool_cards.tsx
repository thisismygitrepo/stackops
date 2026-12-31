import { useEffect, useState } from "react";
import { Icon } from "../../../../scripts/dom";
import { on, state } from "../../../../scripts/state";
import { LinkCard, Tile } from "../../cards";
import type { AppContext } from "../../context";
import { formatBytes, hueOf, plural, titleOf } from "../../words";
import type { ScanStarter } from "./scan_start";
import { readCloud, readDownloadPlace, readLocker, readRuns } from "./tools_api";

// One family, in the order a person meets them: check a file, work with what a scan saved, move a file to or from the cloud, lock one.
const PATHS = [
  "devops security install",
  "devops security export",
  "devops security upload",
  "devops security download",
  "devops data encrypt",
  "devops data decrypt",
] as const;
type Tool = (typeof PATHS)[number];
// What each one is for, short enough to be read whole on its card.
const BLURBS: Record<Tool, string> = {
  "devops security install": "Put back apps a scan found clean, from the copies it kept.",
  "devops security export": "Save one scan as four files, to open in a spreadsheet.",
  "devops security upload": "Send one file to your cloud storage and get a link to share.",
  "devops security download": "Paste a link, see what the file is, and fetch it.",
  "devops data encrypt": "Lock a file or a folder with a password or a key.",
  "devops data decrypt": "Open a locked file with its password or its key.",
};
type Fact = [tone: "good" | "warn" | "", text: string];
type Readers = { runs: typeof readRuns; cloud: typeof readCloud; place: typeof readDownloadPlace; locker: typeof readLocker };

const FACTS: Record<Tool, (read: Readers) => Promise<Fact>> = {
  "devops security install": async read => {
    const { runs } = await read.runs();
    const fit = runs.find(run => run.installable > 0);
    return fit ? ["good", `${plural(fit.installable, "app")} ready to install`] : ["", runs.length ? "No scan kept copies" : "No scans yet"];
  },
  "devops security export": async read => {
    const { runs } = await read.runs();
    return runs.length ? ["good", plural(runs.length, "saved scan")] : ["", "No scans yet"];
  },
  "devops security upload": async read => {
    const cloud = await read.cloud();
    return cloud.problem ? ["warn", "No cloud set up yet"] : ["good", `Goes to ${cloud.name}`];
  },
  "devops security download": async read => {
    const place = await read.place();
    return place.ready ? ["good", `${formatBytes(place.free)} free here`] : ["warn", "Not available here"];
  },
  "devops data encrypt": async read => {
    const locker = await read.locker();
    return locker.gpg ? ["good", `GPG ${locker.version} · ${plural(locker.keys.length, "key")}`] : ["warn", "GPG is not installed"];
  },
  "devops data decrypt": async read => {
    const locker = await read.locker();
    const mine = locker.keys.filter(key => key.mine).length;
    return locker.gpg ? ["good", mine ? `${plural(mine, "private key")} here` : "Passwords only, no keys here"] : ["warn", "GPG is not installed"];
  },
};

function useFacts() {
  const [facts, setFacts] = useState<Partial<Record<Tool, Fact>>>({});
  useEffect(() => {
    let request: AbortController;
    function reload() {
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      function once<T>(read: (signal: AbortSignal) => Promise<T>) {
        let pending: Promise<T> | undefined;
        return () => (pending ??= read(signal));
      }
      const read = { runs: once(readRuns), cloud: once(readCloud), place: once(readDownloadPlace), locker: once(readLocker) };
      for (const path of PATHS) {
        if (!state.nodes.has(path)) continue;
        const show = (fact: Fact) => {
          if (!signal.aborted) setFacts(previous => ({ ...previous, [path]: fact }));
        };
        FACTS[path](read).then(show, () => show(["", "Could not be read"]));
      }
    }
    const unsubscribe = on("data-stale", reload);
    reload();
    return () => {
      unsubscribe();
      request.abort();
    };
  }, []);
  return facts;
}

export function ToolCards({ tools, starter }: Pick<AppContext, "tools"> & { starter: ScanStarter }) {
  const facts = useFacts();
  return (
    <div className="tool-grid">
      <button className="tool-card lit sec-card" type="button" onClick={starter.file}>
        <Tile size={40} hue={hueOf("devops security scan")} emoji icon="🔎" />
        <span className="tool-card-text">
          <strong>Scan a file</strong>
          <span>Check a download, or any other file, before you open it.</span>
          <small className="sec-card-fact">
            <i />
            <span>Checked by VirusTotal</span>
          </small>
        </span>
        <Icon name="arrow" size={14} />
      </button>
      {PATHS.map(path => {
        const node = state.nodes.get(path);
        if (!node) return null;
        const [tone, text] = facts[path] ?? ["", "Reading"];
        return (
          <button className="tool-card lit sec-card" type="button" key={path} onClick={() => tools.open(path)}>
            <Tile size={40} hue={hueOf(node.path)} emoji icon={node.icon || "✨"} />
            <span className="tool-card-text">
              <strong>{titleOf(node)}</strong>
              <span>{BLURBS[path]}</span>
              <small className={`sec-card-fact ${tone}`}>
                <i />
                <span>{text}</span>
              </small>
            </span>
            <Icon name="arrow" size={14} />
          </button>
        );
      })}
      <LinkCard
        href="#/vault"
        name="devops vault"
        emoji="🔐"
        title="Vault"
        blurb="The logins, keys and tokens kept for you."
      />
    </div>
  );
}
