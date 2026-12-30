import { Fragment, useState } from "react";
import { Search, Segments } from "../../../controls";
import type { Activity } from "../../../activity";
import type * as Wire from "../../../../../api/contracts";
import { state } from "../../../../../scripts/state";
import { agentButton } from "../../../agent_ask";
import { editFile } from "../../../space_kit";
import { button, copyChip, glyphTile, notice, pathChip, pill } from "../../../widgets";
import { plural } from "../../../words";
import { cardHead } from "../kit";
type SortKey = "file" | "kind" | "name";

const SORTS: [SortKey, string][] = [
  ["file", "As in the file"],
  ["name", "By name"],
  ["kind", "By type"],
];
const KIND_HUES: Record<string, number> = { Ed25519: 150, RSA: 30 };
// An RSA key shorter than this is weaker than what OpenSSH makes today.
const SHORT_RSA_BITS = 3072;
const FILTER_FROM = 6;

const shortPrint = (fingerprint: string) => `${fingerprint.slice(0, 22)}…`;

export function keyFacts(key: Pick<Wire.AllowedKey, "kind" | "bits" | "fingerprint" | "type">) {
  return (
    <>
      {pill(key.kind === "RSA" ? `RSA ${key.bits}` : key.kind)}
      {key.kind === "RSA" && key.bits < SHORT_RSA_BITS && pill("Short key", "warn")}
      {key.fingerprint && copyChip(key.fingerprint, shortPrint(key.fingerprint))}
    </>
  );
}

export function KeysCard({ activity, overview }: { activity: Activity; overview: Wire.KeysOverview }) {
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState("");
  const [sort, setSort] = useState<SortKey>("file");
  const term = filter.trim().toLowerCase();
  const { keys, files, user, problem } = overview;
  const kinds = [...new Set(keys.filter(key => key.kind).map(key => key.kind))].sort();
  const kind = kinds.includes(selected) ? selected : "";
  const found = keys.filter(
    key => (kind === "" || key.kind === kind) && `${key.name} ${key.kind} ${key.type} ${key.fingerprint}`.toLowerCase().includes(term),
  );
  // A key without a name, or one that is not usable and so has no type, goes to the end of the order that would have needed it.
  const lacks = (key: Wire.AllowedKey) => (sort === "name" ? key.name === "" : key.kind === "");
  const ordered =
    sort === "file"
      ? found
      : [...found].sort(
          (left, right) =>
            Number(lacks(left)) - Number(lacks(right)) ||
            (sort === "kind" && left.kind.localeCompare(right.kind)) ||
            left.name.localeCompare(right.name),
        );
  const shown = keys.length > 0 ? [...new Set(keys.map(key => key.file))] : files.slice(0, 1);

  const row = (key: Wire.AllowedKey) => (
    <li key={key.file + ":" + key.line} className={`network-key${key.problem ? " broken" : ""}`}>
      {glyphTile("key", KIND_HUES[key.kind] ?? 252, 38)}
      <div className="network-key-text">
        <strong>{key.name || "No name"}</strong>
        {key.problem ? (
          <span className="network-key-problem">{`Line ${key.line}: ${key.problem}`}</span>
        ) : (
          <div className="network-key-facts">
            {keyFacts(key)}
            {key.limits.length > 0 && pill(`Limited: ${key.limits.join(", ")}`, "accent")}
          </div>
        )}
      </div>
      {key.problem && pill("Unusable", "bad")}
    </li>
  );

  return (
    <section className="network-card network-ssh-keys">
      {cardHead("Who can sign in", <span className="count">{keys.length ? plural(keys.length, "key") : ""}</span>)}
      {keys.length >= FILTER_FROM && (
        <div className="network-toolbar">
          <div className="chip-row">
            {kinds.length > 1 &&
              ["", ...kinds].map(id => (
                <button className="chip-button" type="button" key={id} aria-pressed={id === kind} onClick={() => setSelected(id)}>
                  <span>{id || "All"}</span>
                  <b>{id ? keys.filter(key => key.kind === id).length : keys.length}</b>
                </button>
              ))}
          </div>
          <span className="spacer" />
          <Segments options={SORTS} chosen={sort} onPick={setSort} />
          <Search label="Filter keys" text={filter} change={setFilter} />
        </div>
      )}
      <ul className="network-key-list">
        {problem ? (
          <li>{notice({ glyph: "alert", tone: "bad", title: "The list of keys could not be read", body: problem })}</li>
        ) : keys.length === 0 ? (
          <li>
            {notice({
              glyph: "key",
              title: "Nobody can sign in with a key yet",
              body: `A key added here lets its owner sign in as ${user} without a password.`,
            })}
          </li>
        ) : ordered.length ? (
          ordered.map(row)
        ) : (
          <li>{notice({ glyph: "search", title: "No key matches", body: "Try another word, or another type." })}</li>
        )}
      </ul>
      <footer className="network-card-foot">
        <span className="dim">{keys.length > 0 ? `Whoever holds one of these signs in as ${user}. They are kept in` : "Keys will be kept in"}</span>
        {shown.map(file => (
          <Fragment key={file}>{pathChip(file)}</Fragment>
        ))}
        <span className="spacer" />
        {keys.length > 0 &&
          agentButton(
            activity,
            {
              title: "The allowed keys",
              commands: ["devops network ssh add-key"],
              files: [{ label: "the file of allowed keys", path: shown[0] }],
              about: "The public keys that may sign in to this machine over SSH, one to a line. Taking a line out takes that key's access away.",
            },
            { small: true },
          )}
        {keys.length > 0 &&
          state.boot.platform !== "Windows" &&
          button({
            label: "Edit the file",
            glyph: "pencil",
            small: true,
            title: "Opens the file in a text editor inside the activity panel. Deleting a line takes that key's access away.",
            onclick: () => editFile(activity, { title: "the allowed keys", kind: "file", path: shown[0] }),
          })}
      </footer>
    </section>
  );
}
