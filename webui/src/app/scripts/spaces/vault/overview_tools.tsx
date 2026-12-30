import type { AppContext } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { useEffect, useState } from "react";
import { request, state } from "../../../../scripts/state";
import { ToolCard } from "../../cards";
import { blurbOf, formatBytes, plural } from "../../words";
import { kindOf, rotationNote, valueCount } from "./words";

// Searching has no card: the list of logins above the cards is where the vault is searched.
const SECRET_TOOLS = ["devops vault load", "devops vault add", "devops vault rotate", "devops vault delete"];
const FILE_TOOLS = ["devops vault validate", "devops vault stats", "devops vault subset", "devops vault init", "devops vault path"];
const BITWARDEN_TOOLS = ["devops vault bitwarden login-and-unlock", "devops vault bitwarden search", "devops vault bitwarden sync", "devops vault bitwarden clean-cache"];
const GROUPS = [
  { title: "Secrets", paths: SECRET_TOOLS },
  { title: "The vault file", paths: FILE_TOOLS },
  { title: "Bitwarden", paths: BITWARDEN_TOOLS },
];
export type CardStates = Record<string, { text: string; tone: string; off?: boolean }>;
const NOT_INSTALLED = { text: "Not installed here", tone: "", off: true };

// What each vault file card says about the files, from what the list of logins already read. Nothing more is asked of the server for it.
export function fileStates(sources: Wire.VaultSourceView[]): CardStates {
  const there = sources.filter((source) => source.exists);
  const broken = there.filter((source) => source.problem);
  const logins = sources.flatMap((source) => source.logins);
  const due = logins.reduce((total, login) => total + login.secrets.filter((secret) => rotationNote(secret.rotation)?.tone === "warn").length, 0);
  const missing = sources.filter((source) => !source.exists);
  return {
    "devops vault validate":
      broken.length > 0 ? { text: broken.length === 1 ? "A file cannot be read" : `${broken.length} files cannot be read`, tone: "bad" }
      : there.length === 0 ? { text: "No vault file yet", tone: "" }
      : due > 0 ? { text: `Reads fine · ${plural(due, "secret")} due for replacement`, tone: "warn" }
      : { text: "Reads fine", tone: "good" },
    "devops vault stats": logins.length > 0 ? { text: `${plural(logins.length, "login")} · ${plural(logins.reduce((total, login) => total + valueCount(login), 0), "value")}`, tone: "" } : { text: "Nothing to count yet", tone: "", off: true },
    "devops vault subset": logins.length > 0 ? { text: `${plural(logins.length, "login")} to choose from`, tone: "" } : { text: "Nothing to copy yet", tone: "", off: true },
    "devops vault init":
      missing.length === 0 ? { text: there.length === 1 ? "Your file exists" : "Every file exists", tone: "", off: true }
      : { text: missing.some((source) => kindOf(source.name) === "user") ? "Yours is not created yet" : "This project has none yet", tone: "" },
  };
}

// What each Bitwarden card can say without running Bitwarden or opening its cache: whether the program is installed, and what is saved here.
function bitwardenStates(place: Wire.BitwardenPlace): CardStates {
  const cache = place.cache_exists ? { text: `${formatBytes(place.cache_bytes)} saved on this machine`, tone: "" } : { text: "Nothing saved", tone: "", off: true };
  if (!place.installed) return { ...Object.fromEntries(BITWARDEN_TOOLS.map((path) => [path, NOT_INSTALLED])), "devops vault bitwarden clean-cache": cache };
  return { "devops vault bitwarden login-and-unlock": { text: "Installed", tone: "" }, "devops vault bitwarden clean-cache": cache };
}

export function ToolSections({ tools, files }: Pick<AppContext, "tools"> & { files: CardStates }) {
  const [bitwarden, setBitwarden] = useState<CardStates>({});
  useEffect(() => {
    const controller = new AbortController();
    request<Wire.BitwardenPlace>("GET", "/api/vault/bitwarden/place", undefined, controller.signal)
      .then((place) => setBitwarden(bitwardenStates(place)), () => {});
    return () => controller.abort();
  }, []);

  return GROUPS.map(({ title, paths }) => (
    <section key={title} className="block">
      <div className="section-head"><h2>{title}</h2></div>
      <div className="tool-grid">
        {paths.map(path => {
          const node = state.nodes.get(path);
          if (!node) return null;
          const status = files[path] ?? bitwarden[path];
          return (
            <ToolCard key={path} tools={tools} node={node} title={blurbOf(node)}
              className={status?.off ? "vault-tools-card-off" : undefined}>
              {status && <em className={`vault-tools-card-state ${status.tone}`}>{status.text}</em>}
            </ToolCard>
          );
        })}
      </div>
    </section>
  ));
}
