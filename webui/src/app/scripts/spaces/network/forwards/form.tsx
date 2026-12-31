import { useEffect, useState } from "react";
import { useProbe } from "../../load";
import type { Activity } from "../../../activity";
import type { Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { icon, toast } from "../../../../../scripts/dom";
import { api, request } from "../../../../../scripts/state";
import { Combo } from "../../../combo";
import { capture } from "../../../data";
import { field } from "../../../widgets";
import { cardHead, choiceCards } from "../kit";
import { API, PATHS } from "../words";

const SUGGESTION_LIMIT = 40;
const PORT_CHECK_MILLISECONDS = 300;
const WAYS = [
  ["task", "While StackOps is open", "Runs as a task in the Activity panel, where it can ask for a password. It ends when you stop the task or close StackOps."],
  [
    "background",
    "Until I stop it",
    "Keeps forwarding after StackOps is closed, until you stop it in the list below or the machine restarts. It cannot ask for a password, so the other machine has to accept your key.",
  ],
];
const portOf = (text: string) => (/^\d{1,5}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= 65535 ? Number(text) : null);

export function ForwardForm({ activity, onStarted, preset }: { activity: Activity; preset: Preset; onStarted: (result: { wait: boolean }) => void }) {
  const [way, setWay] = useState("task");
  const [starting, setStarting] = useState(false);
  const [hosts, setHosts] = useState<Wire.SshHost[]>([]);
  const [machine, setMachine] = useState("");
  const [there, setThere] = useState("");
  const [here, setHere] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request<{ hosts: Wire.SshHost[] }>("GET", `${API}/forwards/hosts`, undefined, controller.signal).then(
      answer => setHosts(answer.hosts),
      () => {},
    );
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (preset.destination) setMachine(preset.destination);
    if (preset.remote_port) setThere(preset.remote_port);
    if (preset.local_port) setHere(preset.local_port);
  }, [preset]);
  const host = machine.trim();
  const remote = portOf(there);
  const local = here.trim() ? portOf(here) : remote;
  const free = useProbe(starting ? null : local, PORT_CHECK_MILLISECONDS, (port, signal) =>
    request<Wire.PortAnswer>("GET", `${API}/forwards/port?port=${port}`, undefined, signal),
  )?.data;
  const badPort = (!!there.trim() && !remote) || (!!here.trim() && !local);
  const node = (glyph: string, title: string, port: string, side: string) => (
    <div className={`network-fwd-node ${side}`}>
      {icon(glyph, 20)}
      <strong>{title}</strong>
      <code>{port}</code>
    </div>
  );

  // A background forward that failed says only where its log is. The log's last line is the other machine's own reason, so that is shown.
  async function explain(error: Error) {
    const log = /see (\S+\.log)/.exec(error.message)?.[1];
    const text = log
      ? await api.file(log).then(
          file => file.text,
          () => "",
        )
      : "";
    const last = text
      .split("\n")
      .map(line => line.trim())
      .filter(Boolean)
      .at(-1);
    return last ? `The forward did not start. SSH said: ${last}` : error.message;
  }

  const ready = !starting && !!host && !!remote && !!local && free?.free !== false;
  async function submit() {
    if (!ready) return;
    setStarting(true);
    // Options first, then `--`: what was typed as the machine is always read as its name, even when it starts with a dash.
    const run = [
      ...PATHS.mapPort.split(" "),
      "--local-port",
      String(local),
      ...(way === "background" ? ["--background", "--json"] : []),
      "--",
      host,
      String(remote),
    ];
    try {
      if (way === "background") {
        const { json } = await capture<{ url?: string }>(run);
        toast(`Forwarding. Port ${remote} on ${host} now answers at ${json?.url ?? `127.0.0.1:${local}`}.`, "info");
        onStarted({ wait: false });
      } else {
        await activity.start({ title: `Forward ${host}:${remote}`, emoji: "🔀", arguments: run, interactive: true, reveal: true });
        onStarted({ wait: true });
      }
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(way === "background" ? await explain(error) : error.message);
    } finally {
      setStarting(false);
    }
  }

  return (
    <form
      className="network-card network-fwd-form"
      onSubmit={event => {
        event.preventDefault();
        void submit();
      }}
    >
      {cardHead("New forward")}
      <div className="network-fwd-fields">
        {field(
          "Machine",
          <Combo
            value={machine}
            label="Machine"
            glyph="server"
            onInput={setMachine}
            onPick={option => setMachine(option.value)}
            placeholder={
              hosts.length ? `Pick one of ${hosts.length.toLocaleString()} machines, or type user@host` : "Type a machine, such as user@host"
            }
            emptyText="No machine in your SSH config matches. What you typed is used as it is."
            suggest={async term => {
              const wanted = term.trim().toLowerCase();
              return hosts
                .filter(host => `${host.name} ${host.address}`.toLowerCase().includes(wanted))
                .slice(0, SUGGESTION_LIMIT)
                .map(host => ({ value: host.name, hint: host.address }));
            }}
          />,
        )}
        {field(
          "Port there",
          <input className="text-input" value={there} inputMode="numeric" placeholder="5432" onChange={e => setThere(e.target.value)} />,
          "Where its service listens.",
        )}
        {field(
          "Port here",
          <input className="text-input" value={here} inputMode="numeric" placeholder="Same" onChange={e => setHere(e.target.value)} />,
          "Default: the same number.",
        )}
      </div>
      {badPort && <p className="network-key-bad">A port is a number between 1 and 65535.</p>}
      <div className="network-fwd-map">
        {node("monitor", "This machine", `127.0.0.1:${local ?? "?"}`, "here")}
        <div className="network-fwd-wire">
          <span>through SSH</span>
          <i />
        </div>
        {node("server", host || "The other machine", `port ${remote ?? "?"}`, "there")}
      </div>
      <p className="network-fwd-sentence">
        {host && remote && local
          ? `Whatever answers on port ${remote} on ${host} will answer at 127.0.0.1:${local} on this machine, for as long as the forward runs. Nothing outside this machine can reach it.`
          : "Pick the machine and the port its service listens on. The forward makes that port answer on this machine."}
      </p>
      {free && (
        <p className={"network-fwd-port " + (free.free ? "good" : "bad")}>
          {icon(free.free ? "check" : "alert", 14)}
          <span>
            {free.free
              ? `Port ${local} is free on this machine.`
              : `Port ${local} cannot be used here. ${free.reason} Pick another port for this machine.`}
          </span>
        </p>
      )}
      <div className="field">
        <span className="field-label">
          <span>Keep it running</span>
        </span>
        {choiceCards(WAYS, { value: way, onPick: setWay })}
      </div>
      <div className="network-card-actions">
        <button className="btn primary" type="submit" disabled={!ready}>
          {icon("play", 16)}
          <span>{starting ? "Starting…" : "Start forwarding"}</span>
        </button>
      </div>
    </form>
  );
}
