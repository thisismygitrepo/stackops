import type { ReactNode } from "react";
import "../../../styles/cloud_family.css";
import { icon } from "../../../../scripts/dom";
import { HttpError } from "../../../../scripts/state";
import { olderServer, orRestart } from "../../server_restart";
import { button, copyChip, notice } from "../../widgets";

// What the cloud tools say and draw the same way: the ticket of what will happen, the way out when rclone or a cloud account is missing,
// a view that could not be read, and a failure in plain words with the program's own words folded away.

type TicketEnd = { place: string; glyph: string; name: string; detail: string };
type TicketStep = { tone?: string; glyph: string; text: string };

const end = ({ place, glyph, name, detail }: TicketEnd) => (
  <div className="cloud-ticket-end">
    <span className="cloud-ticket-place">
      {icon(glyph, 13)}
      <span>{place}</span>
    </span>
    <strong title={name}>{name}</strong>
    <span className="cloud-ticket-detail" title={detail}>
      {detail}
    </span>
  </div>
);

// What is about to happen, as a ticket: where the thing is now, where it will be and under what name, what is done to it on the way (in
// the order it happens), and what stays as it is. `lit` marks a plan that is whole.
export function ticket({ from, to, steps, words, lit = false }: { from: TicketEnd; to: TicketEnd; steps: TicketStep[]; words: string; lit?: boolean }) {
  return (
    <div className={lit ? "cloud-ticket lit" : "cloud-ticket"} role="status">
      <div className="cloud-ticket-way">
        {end(from)}
        <span className="cloud-ticket-arrow" aria-hidden="true">
          {icon("arrow", 18)}
        </span>
        {end(to)}
      </div>
      <ul className="cloud-ticket-steps">
        {steps.map(step => (
          <li key={step.text} className={step.tone ?? ""}>
            {icon(step.glyph, 13)}
            <span>{step.text}</span>
          </li>
        ))}
      </ul>
      <p className="cloud-ticket-words">{words}</p>
    </div>
  );
}

// What stands in the ticket's place while the plan is not whole: the one thing to do next.
export const waiting = (text: string) => (
  <p className="cloud-ticket-waiting">
    {icon("info", 15)}
    <span>{text}</span>
  </p>
);

// What rclone, SSH and the cloud services say when something fails, and what that means. The first that fits is used.
const REASONS: [RegExp, string][] = [
  [/quota|insufficient storage|no space left|\b507\b/i, "The storage is full: there is no room left for this."],
  [
    /invalid_grant|token[^.\n]{0,40}expired|couldn't fetch token|InvalidAuthenticationToken|\b401\b|unauthenticated|AADSTS/i,
    "The saved sign-in for this cloud account is no longer accepted. Sign in to it again, then try once more.",
  ],
  [/rate ?limit|too many requests|\b429\b/i, "The cloud asked for a pause after too many requests. Wait a minute, then try again."],
  [
    /unable to decrypt configuration|config(uration)? (file )?password/i,
    "rclone's settings are locked with a password, which cannot be typed here. Unlock them in a terminal first.",
  ],
  [/didn't find section in config file|couldn't find remote|unknown remote/i, "rclone no longer has that cloud account."],
  [
    /cannot find prior Path1 or Path2 listings|bisync (critical error|aborted)|must run --resync/i,
    "The record of the last two-way sync is missing or damaged, so changes on the two sides cannot be told apart.",
  ],
  [/\b403\b|permission denied|access denied|forbidden|insufficientPermissions/i, "The cloud account is not allowed to do this there."],
  [
    /no such host|dial tcp|network is unreachable|connection (refused|reset)|i\/o timeout|timed out|TLS handshake|name resolution|could not resolve/i,
    "The cloud could not be reached. Check the internet connection, then try again.",
  ],
  [/(directory|object|file) not found|itemNotFound|\b404\b/i, "What was asked for is no longer there."],
];

// A failure as a sentence a person can act on. `detail` holds the program's own words when the sentence is this module's, else nothing.
export function plainReason(raw: string) {
  const text = raw.trim();
  const known = REASONS.find(([pattern]) => pattern.test(text));
  return known ? { words: known[1], detail: text } : { words: text, detail: "" };
}

export const details = (text: string): ReactNode =>
  text && (
    <details className="cloud-details">
      <summary>Details</summary>
      <pre>{text}</pre>
    </details>
  );

// A view that could not read what it shows. A route that is not there at all means the page files are newer than the server that is
// running: the server only learns new routes when it starts.
export function loadFailure(error: Error, retry: () => void, title = "This didn't load") {
  const stale = error instanceof HttpError && error.status === 404 && !error.payload;
  const reason = plainReason(error.message);
  return notice({
    glyph: "alert",
    tone: "bad",
    title: stale ? "Restart the web UI to see this" : title,
    body: stale ? olderServer() : reason.words,
    action: (
      <div className="cloud-way-out">
        {!stale && details(reason.detail)}
        {orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: retry }))}
      </div>
    ),
  });
}

// Why no cloud can be used on this machine yet, with the way out: a page to go to or a command to run in a terminal.
export type AccountProblem = "no_rclone" | "none" | "unreadable";
const ACCOUNT_PROBLEMS: Record<AccountProblem, { glyph: string; title: string; body: string; command?: string }> = {
  no_rclone: {
    glyph: "plug",
    title: "rclone is not installed",
    body: "Cloud storage is reached through rclone, a program that talks to Google Drive, OneDrive, Dropbox and many more. Install it, add your cloud account to it, then come back.",
  },
  none: {
    glyph: "globe",
    title: "No cloud account is set up yet",
    body: "rclone is installed but knows no cloud account. Add one in a terminal with the command below. It asks which service it is and signs you in.",
    command: "rclone config",
  },
  unreadable: { glyph: "alert", title: "The cloud accounts could not be read", body: "rclone is installed, but asking it for its accounts failed." },
};
export const CONNECT_REQUEST = "Help me connect my cloud storage to rclone on this machine.";

// `leave` closes the sheet the notice is in, on the way to the Apps page. `retry` reads the accounts again.
export function accountProblem(kind: AccountProblem, said: string, { retry, leave }: { retry: () => void; leave: () => void }) {
  const problem = ACCOUNT_PROBLEMS[kind];
  const reason = said ? plainReason(said) : null;
  return notice({
    glyph: problem.glyph,
    title: problem.title,
    body: reason && reason.detail ? reason.words : reason ? `${problem.body} rclone said: ${reason.words}` : problem.body,
    action: (
      <div className="cloud-way-out">
        {reason && details(reason.detail)}
        {problem.command && (
          <div className="cloud-way-out-command">
            <span>Run this in a terminal</span>
            {copyChip(problem.command)}
          </div>
        )}
        <div className="cloud-way-out-actions">
          {button({ label: "Check again", glyph: "refresh", small: true, onclick: retry })}
          {kind === "no_rclone" && (
            <a className="btn primary small" href="#/apps/rclone" onClick={leave}>
              {icon("download", 14)}
              <span>Install rclone</span>
            </a>
          )}
        </div>
      </div>
    ),
  });
}
