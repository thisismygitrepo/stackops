import type { AppContext } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { useEffect, useState } from "react";
import { request, state } from "../../../../scripts/state";
import { ToolCard } from "../../cards";
import { sectionHead, emojiTile } from "../../widgets";
import { blurbOf, plural, titleOf } from "../../words";
import { kindOf, rotationNote, valueCount } from "./words";

// The page's tools, in two ranks. What is done to secrets stands as cards. What is looked at, the files and Bitwarden, stands under them as
// a row of slim links, each saying how things stand. Adding has no card, because it is the page's main button, and searching has none,
// because the list above is the search. Bitwarden's four commands share one page, so they share one link.
const ROTATE = "devops vault rotate";
const SECRET_TOOLS = ["devops vault load", ROTATE, "devops vault delete", "devops vault subset"];
const CHECK = "devops vault validate";
const HOLDS = "devops vault stats";
const WHERE = "devops vault path";
const CREATE = "devops vault init";
const BITWARDEN = "devops vault bitwarden search";
const BITWARDEN_BLURB = "Find a login kept in Bitwarden, unlock it, and bring this machine's copy up to date.";

type Standing = { text: string; tone: string };

// What each tool can say about the vault from what the list of logins already read. Nothing more is asked of the server for it.
function standings(sources: Wire.VaultSourceView[]): Record<string, Standing | undefined> {
  const there = sources.filter(source => source.exists);
  const broken = there.filter(source => source.problem);
  const logins = sources.flatMap(source => source.logins);
  const due = logins.reduce((total, login) => total + login.secrets.filter(secret => rotationNote(secret.rotation)?.tone === "warn").length, 0);
  const values = logins.reduce((total, login) => total + valueCount(login), 0);
  const mine = sources.some(source => !source.exists && kindOf(source.name) === "user");
  return {
    [ROTATE]: due > 0 ? { text: `${due.toLocaleString()} due for replacement`, tone: "warn" } : undefined,
    [CHECK]:
      broken.length > 0
        ? { text: broken.length === 1 ? "A file cannot be read" : `${broken.length} files cannot be read`, tone: "bad" }
        : { text: there.length === 1 ? "It reads fine" : "They read fine", tone: "good" },
    [HOLDS]: { text: `${plural(logins.length, "login")} · ${plural(values, "value")}`, tone: "" },
    [WHERE]: { text: there.length > 0 ? `In ${plural(there.length, "file")}` : "Nowhere yet", tone: "" },
    [CREATE]: { text: mine ? "Yours is not created yet" : "This project has none yet", tone: "" },
  };
}

// `sources` are the vault files as the list read them, or null when they could not be read: then every tool is offered and none says how
// things stand. A tool with nothing to work on here is left out.
export function ToolSections({ tools, sources }: Pick<AppContext, "tools"> & { sources: Wire.VaultSourceView[] | null }) {
  const [bitwarden, setBitwarden] = useState<Wire.BitwardenPlace>();
  useEffect(() => {
    const controller = new AbortController();
    request<Wire.BitwardenPlace>("GET", "/api/vault/bitwarden/place", undefined, controller.signal).then(setBitwarden, () => {});
    return () => controller.abort();
  }, []);

  const known = sources ? standings(sources) : {};
  const holds = !sources || sources.some(source => source.logins.length > 0);
  const links = [
    (!sources || sources.some(source => source.exists)) && CHECK,
    holds && HOLDS,
    WHERE,
    (!sources || sources.some(source => !source.exists)) && CREATE,
    BITWARDEN,
  ].filter(path => path !== false);
  const said: Record<string, Standing | undefined> = {
    ...known,
    [BITWARDEN]: { text: bitwarden && !bitwarden.installed ? "Not installed here" : "Find a login kept there", tone: "" },
  };

  const link = (path: string) => {
    const node = state.nodes.get(path);
    if (!node) return null;
    const standing = said[path];
    return (
      <button
        key={path}
        className="vault-tools-link"
        type="button"
        title={path === BITWARDEN ? BITWARDEN_BLURB : blurbOf(node)}
        onClick={() => tools.open(path)}
      >
        {emojiTile(node.icon || "✨", node.path, 32)}
        <span className="vault-tools-link-text">
          <strong>{path === BITWARDEN ? "Bitwarden" : titleOf(node)}</strong>
          {standing && <em className={`vault-tools-card-state ${standing.tone}`}>{standing.text}</em>}
        </span>
      </button>
    );
  };

  return (
    <>
      {holds && (
        <section className="block">
          {sectionHead("Secrets")}
          <div className="vault-tools-cards">
            {SECRET_TOOLS.map(path => {
              const node = state.nodes.get(path);
              const standing = known[path];
              return (
                node && (
                  <ToolCard key={path} tools={tools} node={node} title={blurbOf(node)}>
                    {standing && <em className={`vault-tools-card-state ${standing.tone}`}>{standing.text}</em>}
                  </ToolCard>
                )
              );
            })}
          </div>
        </section>
      )}
      <section className="block">
        {sectionHead("Files and Bitwarden")}
        <div className="vault-tools-links">{links.map(link)}</div>
      </section>
    </>
  );
}
