import { useEffect, useState } from "react";
import { Icon } from "../../../../scripts/dom";
import { on, state } from "../../../../scripts/state";
import { LinkCard, Tile } from "../../cards";
import type { AppContext } from "../../context";
import { blurbOf, formatBytes, hueOf, plural, titleOf } from "../../words";
import { readCloud, readDownloadPlace, readLocker, readRuns } from "./tools_api";

const GROUPS = [
  { title: "Work with saved scans", paths: ["devops security install", "devops security export"] },
  { title: "Files to and from the cloud", paths: ["devops security upload", "devops security download"] },
  { title: "Secrets and encryption", paths: ["devops data encrypt", "devops data decrypt"], vault: true },
] as const;
type Tool = (typeof GROUPS)[number]["paths"][number];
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
      for (const group of GROUPS) {
        for (const path of group.paths) {
          if (!state.nodes.has(path)) continue;
          const show = (fact: Fact) => {
            if (!signal.aborted) setFacts(previous => ({ ...previous, [path]: fact }));
          };
          FACTS[path](read).then(show, () => show(["", "Could not be read"]));
        }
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

export function ToolCards({ tools }: Pick<AppContext, "tools">) {
  const facts = useFacts();
  return GROUPS.map(group => (
    <section key={group.title} className="block">
      <div className="section-head">
        <h2>{group.title}</h2>
      </div>
      <div className="tool-grid">
        {"vault" in group && (
          <LinkCard
            href="#/vault"
            name="devops vault"
            emoji="🔐"
            title="Vault"
            blurb="The logins, keys and tokens kept for you. See, add, change and remove them."
          />
        )}
        {group.paths.map(path => {
          const node = state.nodes.get(path);
          if (!node) return null;
          const [tone, text] = facts[path] ?? ["", "Reading"];
          return (
            <button className="tool-card lit sec-card" type="button" key={path} onClick={() => tools.open(path)}>
              <Tile size={40} hue={hueOf(node.path)} emoji icon={node.icon || "✨"} />
              <span className="tool-card-text">
                <strong>{titleOf(node)}</strong>
                <span>{blurbOf(node)}</span>
                <small className={`sec-card-fact ${tone}`}>
                  <i />
                  <span>{text}</span>
                </small>
              </span>
              <Icon name="arrow" size={14} />
            </button>
          );
        })}
      </div>
    </section>
  ));
}
