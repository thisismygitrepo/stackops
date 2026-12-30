import type { DesktopSetupKind, DesktopStatus, VncTarget } from "../../../../../api/contracts";
import { Icon, toast } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { Button } from "../../../controls";
import { copyChip, copyText } from "../../../widgets";

interface SetupProps {
  status: DesktopStatus;
  target?: VncTarget;
  peek: boolean;
  busy: boolean;
  run: (kind: DesktopSetupKind) => void;
  connect: () => void;
  refresh: () => void;
}

export function Setup({ status, target, peek, busy, run, connect, refresh }: SetupProps) {
  const { setup } = status;
  const command = setup?.command;
  const terminal = () => {
    location.hash = "#/machine/terminal/new";
  };

  if (status.vnc_ready && target)
    return (
      <div className="notice">
        <span className="notice-glyph">
          <Icon name="monitor" size={22} />
        </span>
        <h3>{target.label} ready</h3>
        <p>
          {status.summary} Opens in {peek ? "peek-only" : "full control"} mode.
          {target.apple_ard && " Ensure 'VNC viewers may control screen with password' is enabled in macOS Screen Sharing."}
        </p>
        <Button primary glyph="play" onClick={connect}>
          Connect to desktop
        </Button>
      </div>
    );

  if (!status.has_desktop)
    return (
      <div className="notice">
        <span className="notice-glyph">
          <Icon name="server" size={22} />
        </span>
        <h3>Headless machine</h3>
        <p>{status.summary}</p>
        <Button primary glyph="terminal" onClick={terminal}>
          Open Terminal
        </Button>
      </div>
    );

  if (!setup)
    return (
      <div className="notice">
        <span className="notice-glyph">
          <Icon name="monitor" size={22} />
        </span>
        <h3>Desktop ready</h3>
        <p>{status.summary}</p>
        <Button glyph="refresh" onClick={refresh}>
          Refresh
        </Button>
      </div>
    );

  const direct = setup.kind === "open_macos_sharing" || setup.kind === "open_macos_screen_recording" || setup.kind === "start_x11vnc";
  return (
    <section className="machine-desk-setup">
      <div className="machine-desk-setup-head">
        <h2>{setup.title}</h2>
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
        {direct ? (
          <Button glyph="wrench" primary disabled={busy} onClick={() => run(setup.kind)}>
            {setup.button_label}
          </Button>
        ) : (
          command && (
            <>
              <Button
                glyph="copy"
                primary
                onClick={async () => {
                  if (await copyText(command)) toast("Command copied to clipboard.", "good");
                }}
              >
                {setup.button_label || "Copy command"}
              </Button>
              <Button glyph="terminal" onClick={terminal}>
                Open Terminal
              </Button>
            </>
          )
        )}
        {status.peek_ready && (
          <Button glyph="eye" onClick={connect}>
            Peek now (view-only)
          </Button>
        )}
        <Button glyph="refresh" onClick={refresh}>
          Check again
        </Button>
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
      <h3>Desktop sign-in</h3>
      <p>Enter your {state.boot.host || "machine"} desktop credentials to open the session.</p>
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
