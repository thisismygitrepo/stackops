import { useState } from "react";
import { useProbe } from "../../load";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
import { button, copyChip, field, textBox } from "../../../widgets";
import { API } from "../words";
import { SHARE_API } from "./kit";

const PASSWORD_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const PASSWORD_LENGTH = 14;
const PORT_PAUSE_MILLISECONDS = 300;

export function makePassword(length = PASSWORD_LENGTH) {
  return [...crypto.getRandomValues(new Uint32Array(length))].map(number => PASSWORD_LETTERS[number % PASSWORD_LETTERS.length]).join("");
}

export function pickOne(
  options: string[][],
  { value, blocked = {}, onPick }: { value: string; blocked?: Record<string, string | undefined>; onPick: (value: string) => void },
) {
  return (
    <div className="share-pick">
      <div className="segmented" role="group">
        {options.map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-pressed={id === value}
            disabled={!!blocked[id]}
            title={blocked[id]}
            style={id === value ? { background: "var(--panel-solid)", boxShadow: "var(--shadow)" } : undefined}
            onClick={() => onPick(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="field-hint">{options.find(([id]) => id === value)?.[2]}</p>
      {Object.keys(blocked).length > 0 && <p className="share-blocked">{Object.values(blocked).join(" ")}</p>}
    </div>
  );
}

export function useAccess(overview: Wire.ShareOverview, subject: string) {
  const [selected, setMode] = useState(overview.quick_password ? "quick" : "made");
  const [made, setMade] = useState(() => makePassword());
  const [user, setUser] = useState("");
  const [own, setOwn] = useState("");
  const [reveal, setReveal] = useState(false);
  const mode = selected === "quick" && !overview.quick_password ? "made" : selected;
  const choices = pickOne(
    [
      ["quick", "Quick password", "The password saved on this machine as its quick password."],
      ["made", "A new one", "A password made up here, for this share only."],
      ["own", "My own", "Type the password to use."],
      ["none", "No password", "Nobody is asked anything."],
    ],
    {
      value: mode,
      blocked: overview.quick_password ? {} : { quick: "No quick password is saved on this machine, so that choice is off." },
      onPick: setMode,
    },
  );
  const controls = (
    <div className="share-access">
      {choices}
      {mode === "own" && (
        <div className="share-own">
          {textBox(own, {
            type: reveal ? "text" : "password",
            placeholder: "At least a few characters",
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
          <span className="dim">Hand this to whoever opens the link. It is shown again once sharing starts.</span>
        </div>
      )}
      {mode === "none" ? (
        <p className="network-reason">
          {icon("alert", 14)}
          <span>{`Anyone who can reach this machine's address gets ${subject} without being asked anything.`}</span>
        </p>
      ) : (
        field(
          "Username",
          textBox(user, { placeholder: overview.user, onChange: event => setUser(event.target.value) }),
          `Leave empty for ${overview.user}.`,
        )
      )}
    </div>
  );
  return {
    controls,
    problem: () => (mode === "own" && own === "" ? "Type the password to use." : ""),
    describe: () => ({ mode, user: mode === "none" ? "" : user.trim() || overview.user, password: mode === "made" ? made : null }),
    async toArguments() {
      if (mode === "none") return { arguments: ["--no-auth"], secret: null };
      const named = user.trim() === "" ? [] : ["--username", user.trim()];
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
  const blocked = {
    ...(overview.lan_address ? {} : { lan: "This machine has no address on a local network right now." }),
    ...(overview.tools.ngrok ? {} : { internet: "The internet needs ngrok, which is not installed here." }),
  };
  return {
    controls: pickOne(options, { value: reach, blocked, onPick: setReach }),
    value: reach,
    args: reach === "internet" ? ["--over-internet"] : reach === "local" ? ["--host", "127.0.0.1"] : [],
    problem: reach === "internet" ? blocked.internet : undefined,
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
