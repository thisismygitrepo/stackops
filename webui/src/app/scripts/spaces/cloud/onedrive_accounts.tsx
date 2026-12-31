import { useState, useRef, useEffect, type ReactNode } from "react";
import { useVisibleInterval } from "../../hooks";
import type { Activity } from "../../activity";
import { icon, toast } from "../../../../scripts/dom";
import { showDialog } from "../../overlays";
import { avatar, button, copyText, field, notice, pathChip, pill, textBox } from "../../widgets";
import { failureIn } from "../security/tools_kit";
import { startWatched } from "../security/tools_run";
import { addAccount, signInArguments, startInTurn, type DriveAccount } from "./onedrive_api";
import { safeLink } from "./onedrive_words";
type Challenge = { user_code: string; verification_uri: string; expires_in: number | null };
type SignIn = { account: string; run: Awaited<ReturnType<typeof startWatched>> | null; challenge: Challenge | null };
type FailedSignIn = Pick<SignIn, "account" | "run"> & { reason: string; cancelled: boolean };

const APP_REGISTRATIONS = "https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade";
const CODE_POLL_MILLISECONDS = 400;

export function AccountsBar({
  accounts,
  selected,
  path,
  onPick,
  onAdd,
}: {
  accounts: DriveAccount[];
  selected?: string;
  path?: string;
  onPick: (name: string) => void;
  onAdd: () => void;
}) {
  return (
    <div className="od-accounts-bar">
      {!!accounts.length && (
        <div className="od-accounts" role="tablist" aria-label="OneDrive accounts">
          {accounts.map(account => (
            <button
              key={account.name}
              className="od-account"
              type="button"
              role="tab"
              aria-selected={account.name === selected}
              title={account.signedIn ? `Show ${account.name}'s files` : `${account.name} has to sign in first`}
              onClick={() => onPick(account.name)}
            >
              {avatar(account.name, 28)}
              <span className="od-account-name">{account.name}</span>
              {pill(account.signedIn ? "Signed in" : "Sign-in needed", account.signedIn ? "good" : "warn")}
            </button>
          ))}
        </div>
      )}
      {button({ label: "Add account", glyph: "plus", small: true, onclick: onAdd })}
      <span className="spacer" />
      {path && (
        <span className="od-kept">
          <span className="dim">Accounts are kept in</span>
          {pathChip(path)}
        </span>
      )}
    </div>
  );
}

type AddProps = { taken: string[]; onAdded: (name: string) => void; ask: ReactNode };
export function openAddAccount(props: AddProps) {
  return showDialog({ label: "Add a OneDrive account", size: "small" }, close => <AddAccount {...props} close={close} />);
}
function AddAccount({ taken, onAdded, ask, close }: AddProps & { close: () => void }) {
  const [name, setName] = useState("");
  const [clientId, setId] = useState("");
  const [problem, say] = useState("");
  const [adding, setAdding] = useState(false);
  function reasonAgainst(chosen: string, id: string) {
    if (chosen === "") return "Give the account a name.";
    if (chosen.startsWith("-")) return "A name cannot start with a dash.";
    if (taken.includes(chosen)) return `There is already an account called ${chosen}.`;
    if (id === "") return "Paste the application's ID.";
    if (id.startsWith("-")) return "An application ID does not start with a dash.";
    return "";
  }

  async function submit() {
    const chosen = name.trim();
    const id = clientId.trim();
    const reason = reasonAgainst(chosen, id);
    say(reason);
    if (reason || adding) return;
    setAdding(true);
    try {
      await addAccount(chosen, id);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      say(error.message);
      setAdding(false);
      return;
    }
    close();
    onAdded(chosen);
  }

  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        submit();
      }}
    >
      <h2>Add a OneDrive account</h2>
      <p>After this you sign in once on Microsoft's site. The sign-in is then kept with the account, so it is not asked for again.</p>
      {field(
        "Name",
        textBox(name, { autoFocus: true, placeholder: "personal", onChange: e => setName(e.target.value) }),
        "Yours to choose. It tells your accounts apart here.",
      )}
      {field(
        "Application (client) ID",
        textBox(clientId, { placeholder: "00000000-0000-0000-0000-000000000000", onChange: e => setId(e.target.value) }),
        "From an app you register in the Azure portal. It has to allow personal Microsoft accounts and public client flows, because you sign in with a code on Microsoft's site.",
      )}
      <a className="link od-out" href={APP_REGISTRATIONS} target="_blank" rel="noopener">
        Open app registrations in the Azure portal{icon("external", 13)}
      </a>
      {problem && <p className="od-problem">{problem}</p>}
      <div className="dialog-actions">
        {ask}
        {button({ label: "Cancel", onclick: close })}
        <button className="btn primary" type="submit" disabled={adding}>
          Add account
        </button>
      </div>
    </form>
  );
}

// The code the sign-in command prints first, as one line of JSON, before it waits for the sign-in to finish on Microsoft's side.
function challengeIn(text: string): Challenge | null {
  const line = /\{[^{}]*"status":\s*"authorization_required"[^{}]*\}/.exec(text);
  if (!line) return null;
  try {
    const challenge: unknown = JSON.parse(line[0]);
    if (
      !challenge ||
      typeof challenge !== "object" ||
      !("user_code" in challenge) ||
      !("verification_uri" in challenge) ||
      !("expires_in" in challenge)
    )
      return null;
    const { user_code, verification_uri, expires_in } = challenge;
    return typeof user_code === "string" && typeof verification_uri === "string"
      ? { user_code, verification_uri, expires_in: typeof expires_in === "number" ? expires_in : null }
      : null;
  } catch {
    return null;
  }
}

export function useSignIn(activity: Activity, onDone: (name: string) => void) {
  const [current, setCurrent] = useState<SignIn>();
  const [last, setLast] = useState<FailedSignIn>();
  const active = useRef<SignIn>(undefined);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.run?.show();
    };
  }, []);
  useVisibleInterval(
    () => {
      if (!current?.run) return;
      const challenge = challengeIn(current.run.text());
      if (challenge) setCurrent({ ...current, challenge });
    },
    current?.run && !current.challenge ? CODE_POLL_MILLISECONDS : null,
  );

  const offer = (account: string, words: string) =>
    notice({
      glyph: "key",
      title: `Sign in to use ${account}`,
      body: words || "Microsoft shows you a short code and a page to enter it on. Your password is typed there, never here.",
      action: button({ label: "Sign in with Microsoft", glyph: "key", tone: "primary", onclick: () => start(account) }),
    });

  const failed = ({ account, reason, run }: FailedSignIn) =>
    notice({
      glyph: "alert",
      tone: "bad",
      title: "The sign-in did not go through",
      body: reason ? reason[0].toUpperCase() + reason.slice(1) : "It stopped without saying why. The console has everything it printed.",
      action: (
        <div className="dialog-actions">
          {run && button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: run.show })}
          {button({ label: "Try again", glyph: "refresh", small: true, onclick: () => start(account) })}
        </div>
      ),
    });

  function waiting({ account, run, challenge }: SignIn) {
    const page = challenge && safeLink(challenge.verification_uri);
    const minutes =
      challenge && challenge.expires_in !== null && Number.isFinite(challenge.expires_in) ? Math.max(1, Math.round(challenge.expires_in / 60)) : null;
    return (
      <div className="od-signin-card" role="status">
        <h2>{`Signing in ${account}`}</h2>
        {challenge ? (
          <ol className="od-steps">
            <li>
              <span>Open Microsoft's sign-in page</span>
              {page ? (
                <a className="btn primary small" href={page} target="_blank" rel="noopener">
                  <span>Open the page</span>
                  {icon("external", 14)}
                </a>
              ) : (
                <code>{String(challenge.verification_uri)}</code>
              )}
            </li>
            <li>
              <span>Enter this code there</span>
              <strong className="od-code">{challenge.user_code}</strong>
              {button({
                label: "Copy",
                glyph: "copy",
                small: true,
                onclick: async () => (await copyText(challenge.user_code, "Type the code by hand.")) && toast("Code copied.", "info"),
              })}
            </li>
            <li>
              <span>Sign in and allow access. This page moves on by itself.</span>
            </li>
          </ol>
        ) : (
          <p className="dim">Asking Microsoft for a code…</p>
        )}
        <div className="od-signin-foot">
          <i className="ring" />
          <span>
            {challenge ? `Waiting for you to finish there${minutes ? `. The code works for about ${minutes} minutes.` : "."}` : "One moment."}
          </span>
          <span className="spacer" />
          {run && button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: run.show })}
          {run && button({ label: "Cancel", glyph: "stop", small: true, onclick: run.stop })}
        </div>
      </div>
    );
  }

  function show(viewed: string) {
    if (current?.account === viewed) return waiting(current);
    if (current)
      return notice({
        glyph: "clock",
        title: `${current.account} is signing in`,
        body: "One sign-in runs at a time. Finish that one on Microsoft's site, or cancel it.",
        action: current.run && button({ label: "Cancel that sign-in", glyph: "stop", small: true, onclick: current.run.stop }),
      });
    const ended = last?.account === viewed && last;
    return ended && !ended.cancelled ? failed(ended) : offer(viewed, ended ? "The sign-in was cancelled. Nothing was changed." : "");
  }

  async function start(account: string) {
    if (active.current) return;
    const mine: SignIn = { account, run: null, challenge: null };
    active.current = mine;
    setCurrent({ ...mine });
    setLast(undefined);
    try {
      mine.run = await startInTurn(() =>
        startWatched(activity, { title: `Sign in to OneDrive · ${account}`, emoji: "🔑", arguments: signInArguments(account) }),
      );

      if (!mounted.current) mine.run.show();
      setCurrent({ ...mine });
      const end = await mine.run.ended;
      if (end.ok) onDone(account);
      else setLast({ account, reason: failureIn(end.text), run: mine.run, cancelled: end.stopped });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      setLast({ account, reason: error.message, run: null, cancelled: false });
    } finally {
      active.current = undefined;
      setCurrent(undefined);
    }
  }
  return { show, start };
}
