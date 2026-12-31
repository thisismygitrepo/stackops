import { Fragment, useEffect, useMemo, useState, type Ref } from "react";
import { Segments } from "../../../controls";
import { useProbe } from "../../load";
import type { Activity } from "../../../activity";
import type * as Wire from "../../../../../api/contracts";
import { tildify, toast } from "../../../../../scripts/dom";
import { request, state } from "../../../../../scripts/state";
import { capture } from "../../../data";
import { confirmAction } from "../../../overlays";
import { PathField } from "../../../path_picker/field";
import { field, notice, pill } from "../../../widgets";
import { plural } from "../../../words";
import { cardHead } from "../kit";
import { hostBox, readHosts } from "../tunnel_upkeep/hosts";
import { API, PATHS } from "../words";
import { keyFacts } from "./keys";

const CHECK_DELAY_MILLISECONDS = 350;
const SHORT_NAME = 28;
const WHERES: [string, string][] = [
  ["here", "On this machine"],
  ["there", "On another machine"],
];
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

// A key is allowed on this machine, which lets its owner in here, or put on another machine, which lets its owner in there: the way
// this machine's own key gets onto a machine it should be able to sign in to. The second goes over SSH and may ask for that machine's
// password, so it runs as a task; a pasted key cannot be handed to it, so there the key comes from a file or from GitHub.
export function AddKey({
  activity,
  overview,
  remote,
  onAdded,
  ref,
}: {
  activity: Activity;
  overview: Wire.KeysOverview;
  remote: string | undefined;
  onAdded: () => void;
  ref: Ref<HTMLElement>;
}) {
  const { user, candidates } = overview;
  const [where, setWhere] = useState(remote ? "there" : "here");
  const [machine, setMachine] = useState(remote ?? "");
  // Another page that sends a person here with a machine named (Copy files between machines) arrives with that machine filled in.
  useEffect(() => {
    if (!remote) return;
    setWhere("there");
    setMachine(remote);
  }, [remote]);
  const [hosts, setHosts] = useState<Wire.SshHost[]>([]);
  const [chosen, setWay] = useState("pasted");
  const [paste, setPaste] = useState("");
  const [path, setPath] = useState("");
  const [github, setGithub] = useState("");
  const [adding, setAdding] = useState(false);
  const there = where === "there";
  const way = there && chosen === "pasted" ? "file" : chosen;
  const target = machine.trim();
  useEffect(() => {
    if (there) readHosts().then(setHosts, () => {});
  }, [there]);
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
  // Whether a key is allowed already is known for this machine only, so on another machine every key that reads as one counts.
  const fresh = check?.data?.keys.filter(key => there || !key.allowed).length ?? 0;
  const disabled = adding || (there && !target) || (way === "github" ? !GITHUB_NAME.test(github.trim()) : !fresh || !offered);
  const place = target.length <= SHORT_NAME ? target : "that machine";

  async function submit() {
    if (disabled) return;
    const account = github.trim();
    if (there) return void deploy(account);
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
      clear();
      onAdded();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    } finally {
      setAdding(false);
    }
  }

  function clear() {
    setPaste("");
    setPath("");
    setGithub("");
  }

  async function addFromGithub(account: string) {
    const { text } = await capture([...PATHS.addKey.split(" "), "--github", account]);
    return { added: Number(/New records:\s*(\d+)/.exec(text)?.[1] ?? 0) };
  }

  async function deploy(account: string) {
    const what = way === "github" ? `every key on the GitHub account ${account}` : fresh > 1 ? `these ${fresh} keys` : "this key";
    const agreed = await confirmAction({
      title: `Put ${what} on ${place}?`,
      body: `Whoever holds ${way === "github" || fresh > 1 ? "one of them" : "it"} will be able to sign in to ${target}. This connects to ${target} over SSH. If it asks for that machine's password, type it in the Activity panel.`,
      confirm: "Put it there",
    });
    if (!agreed) return;
    setAdding(true);
    try {
      // Interactive, so a password or a passphrase can be typed where SSH asks for it. `=` keeps a typed name from being read as an option.
      const task = await activity.start({
        title: `Add a key to ${target}`,
        emoji: "🔑",
        arguments: [...PATHS.addKey.split(" "), way === "github" ? `--github=${account}` : `--path=${path.trim()}`, `--remote=${target}`],
        interactive: true,
        reveal: true,
      });
      const ended = await task.done;
      if (ended.exit_code === 0) {
        toast(`The key is on ${target}. Its owner can now sign in there.`, "info");
        clear();
      } else toast(`Nothing was added to ${target}. The Activity panel says why.`);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    } finally {
      setAdding(false);
    }
  }

  const label = adding
    ? "Adding…"
    : there
      ? `Put ${way === "github" ? "them" : fresh > 1 ? `these ${fresh} keys` : "the key"} on ${place || "that machine"}`
      : way === "github"
        ? "Allow every key on that account"
        : fresh > 1
          ? `Allow these ${fresh} keys`
          : "Allow this key";
  return (
    <section className="network-card network-ssh-add" ref={ref}>
      {cardHead("Add a key")}
      <Segments options={WHERES} chosen={where} onPick={setWhere} />
      {overview.problem && !there ? (
        notice({
          glyph: "alert",
          tone: "bad",
          title: "Keys cannot be added here right now",
          body: "The file that holds the allowed keys could not be read, so nothing is written to it.",
        })
      ) : (
        <>
          {there && (
            <div className="field">
              <span className="field-label">
                <span>Machine</span>
              </span>
              {hostBox({
                label: "Machine",
                value: machine,
                hosts: () => hosts,
                placeholder: hosts.length ? `Pick one of ${hosts.length.toLocaleString()} machines, or type user@host` : "Type a machine, such as user@host",
                emptyText: "No machine in your SSH settings matches. What you typed is used as it is.",
                onChange: setMachine,
              })}
              <span className="field-hint">The key lets its owner sign in there. It is how this machine's own key gets onto another one.</span>
            </div>
          )}
          <Segments options={there ? WAYS.slice(1) : WAYS} chosen={way} onPick={setWay} />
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
                        disabled={!!file.problem || (!there && file.keys.every(key => key.allowed))}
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
                            {!there && file.keys.every(key => key.allowed) && pill("Already allowed")}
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
                    {!there && (key.allowed ? pill("Already allowed") : pill("New", "good"))}
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="network-card-actions">
            <button type="button" className="btn primary" onClick={submit} disabled={disabled}>
              <span>{label}</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
}
