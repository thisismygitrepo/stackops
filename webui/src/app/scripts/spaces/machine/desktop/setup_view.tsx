import type { ReactNode } from "react";
import type { DesktopSetupKind, DesktopStatus, VncTarget } from "../../../../../api/contracts";
import { Icon, toast } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { Button } from "../../../controls";
import { copyChip, copyText } from "../../../widgets";

export const MODES = [
  ["control", "Full control"],
  ["peek", "View only"],
] as const;

interface SetupProps {
  status: DesktopStatus;
  target?: VncTarget;
  // How the last session ended, when one did.
  ended?: { label: string; tone: string };
  busy: boolean;
  // The choices to make before connecting, when this desktop has any.
  choices: ReactNode;
  run: (kind: DesktopSetupKind) => void;
  connect: () => void;
}

const openTerminal = () => {
  location.hash = "#/machine/terminal";
};

// What the Desktop page shows while no session is open: the one thing to press to see the desktop, or what has to be put right first.
export function Setup({ status, target, ended, busy, choices, run, connect }: SetupProps) {
  const { setup } = status;
  const command = setup?.command;
  const last = ended && <span className={`pill ${ended.tone}`}>{ended.label}</span>;

  if (status.vnc_ready && target)
    return (
      <section className="machine-desk-setup">
        <div className="machine-desk-setup-head">
          <h2>
            {target.label}
            {last}
          </h2>
          <p>
            {status.summary}
            {target.apple_ard && " It asks for the password set for “VNC viewers may control screen with password” in Screen Sharing."}
          </p>
        </div>
        {choices && <div className="machine-desk-choices">{choices}</div>}
        <div className="machine-desk-setup-actions">
          <Button primary glyph="play" disabled={busy} onClick={connect}>
            Connect
          </Button>
        </div>
      </section>
    );

  if (!status.has_desktop)
    return (
      <div className="notice">
        <span className="notice-glyph">
          <Icon name="server" size={22} />
        </span>
        <h3>This machine has no desktop</h3>
        <p>{status.summary}</p>
        <Button primary glyph="terminal" onClick={openTerminal}>
          Open a terminal instead
        </Button>
      </div>
    );

  if (!setup)
    return (
      <div className="notice">
        <span className="notice-glyph">
          <Icon name="monitor" size={22} />
        </span>
        <h3>Nothing to connect to yet</h3>
        <p>{status.summary}</p>
      </div>
    );

  const direct = setup.kind === "open_macos_sharing" || setup.kind === "open_macos_screen_recording" || setup.kind === "start_x11vnc";
  // Watching is what works right now, so it leads; getting control is the step after. Where watching is not possible, the setup leads.
  return (
    <section className="machine-desk-setup">
      <div className="machine-desk-setup-head">
        <h2>
          {setup.title}
          {last}
        </h2>
        <p>{setup.summary}</p>
      </div>
      {command && <div className="machine-desk-cmd">{copyChip(command)}</div>}
      {setup.steps.length > 0 && (
        <ol className="machine-desk-steps">
          {setup.steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      )}
      {!status.peek_ready && status.peek_reason && <p className="machine-desk-note">{status.peek_reason}</p>}
      <div className="machine-desk-setup-actions">
        {status.peek_ready && (
          <Button glyph="eye" primary disabled={busy} onClick={connect}>
            View the screen
          </Button>
        )}
        {direct ? (
          <Button glyph="wrench" primary={!status.peek_ready} disabled={busy} onClick={() => run(setup.kind)}>
            {setup.button_label}
          </Button>
        ) : (
          command && (
            <>
              <Button
                glyph="copy"
                primary={!status.peek_ready}
                onClick={async () => {
                  if (await copyText(command)) toast("Command copied.", "good");
                }}
              >
                {setup.button_label || "Copy command"}
              </Button>
              <Button glyph="terminal" onClick={openTerminal}>
                Open a terminal
              </Button>
            </>
          )
        )}
      </div>
    </section>
  );
}

interface SignInProps {
  types: string[];
  error: string;
  submit: (values: Record<string, string>) => void;
  cancel: () => void;
}

export function SignIn({ types, error, submit, cancel }: SignInProps) {
  const focus = types.includes("password") ? "password" : types[0];
  return (
    <form
      className="machine-desk-auth"
      onSubmit={event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const credentials: Record<string, string> = {};
        for (const kind of types) credentials[kind] = String(values.get(kind) ?? "");
        submit(credentials);
      }}
    >
      <h3>Sign in to the desktop</h3>
      <p>{state.boot.host || "This machine"} asks who is connecting before it shows its screen.</p>
      {error && <p className="machine-desk-auth-error">{error}</p>}
      {types.map(kind => (
        <label key={kind} className="field">
          <span className="field-label">
            <span>{kind === "username" ? "Username" : kind === "password" ? "Password" : kind}</span>
          </span>
          <input
            required
            autoFocus={kind === focus}
            name={kind}
            className="text-input"
            type={kind === "password" ? "password" : "text"}
            defaultValue={kind === "username" ? state.boot.user : ""}
            autoComplete={kind === "password" ? "current-password" : "username"}
          />
        </label>
      ))}
      <div className="machine-desk-auth-actions">
        <Button onClick={cancel}>Cancel</Button>
        <Button primary type="submit" glyph="lock">
          Sign in
        </Button>
      </div>
    </form>
  );
}
