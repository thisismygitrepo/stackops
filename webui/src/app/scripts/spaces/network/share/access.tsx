import { useState } from "react";
import { useProbe } from "../../load";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
import { button, copyChip, field, textBox } from "../../../widgets";
import { API } from "../words";
import { SHARE_API, installLink } from "./kit";

const PASSWORD_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const PASSWORD_LENGTH = 14;
const PORT_PAUSE_MILLISECONDS = 300;

export function makePassword(length = PASSWORD_LENGTH) {
  return [...crypto.getRandomValues(new Uint32Array(length))].map(number => PASSWORD_LETTERS[number % PASSWORD_LETTERS.length]).join("");
}

// One choice between a few, with a line under it for what the chosen one means. `blocked` maps a choice to why it cannot be used here: it
// can still be picked, and then says so in place of that line, so nothing sits there dimmed.
export function pickOne(
  options: string[][],
  { value, blocked = {}, onPick }: { value: string; blocked?: Record<string, string | undefined>; onPick: (value: string) => void },
) {
  const hint = options.find(([id]) => id === value)?.[2];
  return (
    <div className="share-pick">
      <div className="segmented" role="group">
        {options.map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-pressed={id === value}
            style={id === value ? { background: "var(--panel-solid)", boxShadow: "var(--shadow)" } : undefined}
            onClick={() => onPick(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {blocked[value] ? <p className="share-blocked">{blocked[value]}</p> : hint && <p className="field-hint">{hint}</p>}
    </div>
  );
}

export function useAccess(overview: Wire.ShareOverview, subject: string) {
  const [selected, setMode] = useState(overview.quick_password ? "quick" : "made");
  const [made, setMade] = useState(() => makePassword());
  const [user, setUser] = useState(overview.user);
  const [own, setOwn] = useState("");
  const [reveal, setReveal] = useState(false);
  const mode = selected === "quick" && !overview.quick_password ? "made" : selected;
  const name = user.trim() || overview.user;
  const controls = (
    <div className="share-access">
      {pickOne(
        [
          ...(overview.quick_password ? [["quick", "Quick password", "The quick password saved on this machine."]] : []),
          ["made", "New password"],
          ["own", "My own password"],
          ["none", "No password"],
        ],
        { value: mode, onPick: setMode },
      )}
      {mode === "own" && (
        <div className="share-own">
          {textBox(own, {
            type: reveal ? "text" : "password",
            placeholder: "Password",
            "aria-label": "Password",
            autoComplete: "new-password",
            onChange: event => setOwn(event.target.value),
          })}
          {button({ glyph: "eye", small: true, tone: "ghost", title: "Show or hide the password", onclick: () => setReveal(!reveal) })}
        </div>
      )}
      {mode === "made" && (
        <div className="share-made">
          {copyChip(made)}
          {button({ label: "Another", glyph: "refresh", small: true, tone: "ghost", onclick: () => setMade(makePassword()) })}
          <span className="dim">For this share only. It is shown again once sharing starts.</span>
        </div>
      )}
      {mode === "none" ? (
        <p className="network-reason">
          {icon("alert", 14)}
          <span>{`Anyone who can reach this machine's address gets ${subject} without being asked anything.`}</span>
        </p>
      ) : (
        field("Username", textBox(user, { placeholder: overview.user, onChange: event => setUser(event.target.value) }))
      )}
    </div>
  );
  return {
    controls,
    problem: () => (mode === "own" && own === "" ? "Type the password to use." : ""),
    describe: () => ({ mode, user: mode === "none" ? "" : name, password: mode === "made" ? made : null }),
    async toArguments() {
      if (mode === "none") return { arguments: ["--no-auth"], secret: null };
      const named = name === overview.user ? [] : ["--username", name];
      if (mode === "quick") return { arguments: named, secret: null };
      const { path } = await request<{ path: string }>("POST", `${SHARE_API}/secret`, { password: mode === "made" ? made : own });
      return { arguments: [...named, "--password-file", path], secret: path };
    },
  };
}

export const removeSecret = (path: string | null) =>
  path && request<void>("DELETE", `${SHARE_API}/secret?${new URLSearchParams({ path })}`).catch(() => {});

export function useReach(overview: Wire.ShareOverview, local: boolean) {
  const [reach, setReach] = useState(!overview.lan_address && local ? "local" : "lan");
  const options = [
    [
      "lan",
      "This network",
      overview.lan_address ? `Devices on the same network open it at ${overview.lan_address}.` : "Devices on the same network.",
    ],
    ...(local ? [["local", "This machine only", "Nothing outside this machine can open it."]] : []),
    ["internet", "The internet", "A public address through an ngrok tunnel, for someone anywhere."],
  ];
  const blocked: Record<string, string | undefined> = {
    lan: overview.lan_address ? undefined : "This machine has no address on a local network right now.",
    internet: overview.tools.ngrok ? undefined : "Reaching it from the internet needs ngrok, which is not installed on this machine.",
  };
  return {
    controls: (
      <>
        {pickOne(options, { value: reach, blocked, onPick: setReach })}
        {reach === "internet" && !overview.tools.ngrok && installLink("ngrok")}
      </>
    ),
    value: reach,
    args: reach === "internet" ? ["--over-internet"] : reach === "local" ? ["--host", "127.0.0.1"] : [],
    problem: blocked[reach],
  };
}

export function usePort() {
  const [value, setValue] = useState("");
  const typed = value.trim();
  const checked = useProbe(typed || null, PORT_PAUSE_MILLISECONDS, (port, signal) =>
    request<Wire.PortAnswer>("GET", `${API}/forwards/port?${new URLSearchParams({ port })}`, undefined, signal),
  );
  const free = checked?.data?.free;
  const controls = (
    <div className="share-port">
      {field("Port", textBox(value, { inputMode: "numeric", placeholder: "Any free port", onChange: event => setValue(event.target.value) }))}
      {checked && (
        <span className={"network-fwd-port " + (free ? "good" : "bad")}>
          {icon(free ? "check" : "alert", 14)}
          <span>{free ? `Port ${typed} is free` : (checked.data?.reason ?? checked.error?.message)}</span>
        </span>
      )}
    </div>
  );
  return { controls, problem: typed && !free ? "Choose a port that is free, or leave it empty." : "", args: typed ? ["--port", typed] : [] };
}

export function Switch({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button className="toggle-row" type="button" role="switch" aria-checked={value} disabled={disabled} onClick={() => onChange(!value)}>
      <span className="share-switch-text">
        <strong>{label}</strong>
        <span>{hint}</span>
      </span>
      <i className="switch" />
    </button>
  );
}
