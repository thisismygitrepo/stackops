import { Fragment, useMemo, useState, type Ref } from "react";
import { Segments } from "../../../controls";
import { useProbe } from "../../load";
import type * as Wire from "../../../../../api/contracts";
import { tildify, toast } from "../../../../../scripts/dom";
import { request, state } from "../../../../../scripts/state";
import { capture } from "../../../data";
import { confirmAction } from "../../../overlays";
import { PathField } from "../../../path_picker/field";
import { field, notice, pill } from "../../../widgets";
import { plural } from "../../../words";
import { cardHead } from "../kit";
import { API, PATHS } from "../words";
import { keyFacts } from "./keys";

const CHECK_DELAY_MILLISECONDS = 350;
const WAYS: [string, string][] = [
  ["pasted", "Paste a key"],
  ["file", "From a file"],
  ["github", "From GitHub"],
];
const GITHUB_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
// How a private key begins, in OpenSSH's and PuTTY's formats. Text like that is refused in the page and never sent anywhere.
const PRIVATE_KEY = /PRIVATE KEY-----|PUTTY-USER-KEY-FILE-/i;
const PRIVATE_KEY_REFUSAL =
  "That is a private key, and it must never leave the machine it belongs to. Paste the public one: a single line that starts with ssh-ed25519 or ssh-rsa.";

export function AddKey({ overview, onAdded, ref }: { overview: Wire.KeysOverview; onAdded: () => void; ref: Ref<HTMLElement> }) {
  const { user, candidates } = overview;
  const [way, setWay] = useState("pasted");
  const [paste, setPaste] = useState("");
  const [path, setPath] = useState("");
  const [github, setGithub] = useState("");
  const [adding, setAdding] = useState(false);
  const refused = way === "pasted" && PRIVATE_KEY.test(paste);
  const offered = useMemo(() => {
    if (way === "pasted" && paste.trim() && !refused) return { source: "pasted", text: paste };
    if (way === "file" && path.trim()) return { source: "file", path: path.trim() };
    return null;
  }, [way, paste, path, refused, overview]);
  const check = useProbe(offered, CHECK_DELAY_MILLISECONDS, (body, signal) =>
    request<{ keys: Wire.NetworkSshKeysKeyView[] }>("POST", `${API}/ssh/keys/check`, body, signal),
  );
  const problem = refused ? PRIVATE_KEY_REFUSAL : check?.error?.message;
  const fresh = check?.data?.keys.filter(key => !key.allowed).length ?? 0;
  const disabled = adding || (way === "github" ? !GITHUB_NAME.test(github.trim()) : !fresh || !offered);

  async function submit() {
    if (disabled) return;
    const account = github.trim();
    if (
      way === "github" &&
      !(await confirmAction({
        title: `Allow every key on ${account}?`,
        body: `Whoever holds a key that is on the GitHub account ${account} right now will be able to sign in to this machine as ${user}. Check the name: a typo allows a stranger's keys.`,
        confirm: "Allow them",
      }))
    )
      return;
    setAdding(true);
    try {
      // The GitHub way runs the CLI's own command: it fetches the keys, checks them and writes them in one go.
      const result = way === "github" ? await addFromGithub(account) : await request<Wire.AddResult>("POST", `${API}/ssh/keys`, offered);
      toast(
        result.added > 0
          ? `${plural(result.added, "key")} added. ${result.added === 1 ? "Its owner" : "Their owners"} can now sign in as ${user}.`
          : "Nothing was added: every one of those keys was already allowed.",
        "info",
      );
      setPaste("");
      setPath("");
      setGithub("");
      onAdded();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    } finally {
      setAdding(false);
    }
  }

  async function addFromGithub(account: string) {
    const { text } = await capture([...PATHS.addKey.split(" "), "--github", account]);
    return { added: Number(/New records:\s*(\d+)/.exec(text)?.[1] ?? 0) };
  }

  return (
    <section className="network-card network-ssh-add" ref={ref}>
      {cardHead("Add a key")}
      {overview.problem ? (
        notice({
          glyph: "alert",
          tone: "bad",
          title: "Keys cannot be added right now",
          body: "The file that holds the allowed keys could not be read, so nothing is written to it.",
        })
      ) : (
        <>
          <Segments options={WAYS} chosen={way} onPick={setWay} />
          <div className="network-add-pane">
            {way === "pasted" ? (
              field(
                "The public key",
                <textarea
                  className="text-input network-key-box"
                  rows={4}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="ssh-ed25519 AAAA… name"
                  aria-label="Public key"
                  value={paste}
                  onChange={e => setPaste(e.target.value)}
                />,
                "One line that starts with ssh-ed25519 or ssh-rsa, as it stands in a file ending in .pub. Several lines add several keys.",
              )
            ) : way === "file" ? (
              <>
                {candidates.length > 0 && (
                  <div className="network-key-picks">
                    <span className="field-label">This machine's own public keys</span>
                    {candidates.map(file => (
                      <button
                        key={file.path}
                        type="button"
                        className="network-key-pick"
                        disabled={!!file.problem || file.keys.every(key => key.allowed)}
                        aria-pressed={path === file.path}
                        onClick={() => setPath(file.path)}
                      >
                        <strong>{tildify(file.path, state.boot.home)}</strong>
                        {file.problem ? (
                          <span className="dim">{file.problem}</span>
                        ) : (
                          <div className="network-key-facts">
                            {file.keys.map(key => (
                              <Fragment key={key.fingerprint}>{keyFacts(key)}</Fragment>
                            ))}
                            {file.keys.every(key => key.allowed) && pill("Already allowed")}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )}
                {field(
                  "Another file",
                  <PathField
                    label="Path of a public key file"
                    kind="file"
                    purpose="ssh-public-key"
                    placeholder="~/Downloads/laptop.pub"
                    start="~/.ssh"
                    value={path}
                    onInput={setPath}
                    onPick={setPath}
                  />,
                  "A public key file anywhere on this machine.",
                )}
              </>
            ) : (
              field(
                "GitHub user",
                <input className="text-input" value={github} placeholder="A GitHub user name" onChange={e => setGithub(e.target.value)} />,
                "Every public key on that account is allowed at once. This asks github.com, so it needs the network.",
              )
            )}
          </div>
          <div className="network-key-check">
            {problem ? (
              <p className="network-key-bad">{problem}</p>
            ) : (
              check?.data?.keys.map(key => (
                <div className="network-key-found" key={key.fingerprint}>
                  <strong>{key.name || "No name"}</strong>
                  <div className="network-key-facts">
                    {keyFacts(key)}
                    {key.allowed ? pill("Already allowed") : pill("New", "good")}
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="network-card-actions">
            <button type="button" className="btn primary" onClick={submit} disabled={disabled}>
              <span>{way === "github" ? "Allow every key on that account" : fresh > 1 ? `Allow these ${fresh} keys` : "Allow this key"}</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
}
