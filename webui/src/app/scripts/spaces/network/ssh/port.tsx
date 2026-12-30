import { Fragment, useEffect, useState, type Ref } from "react";
import { useProbe } from "../../load";
import type { AppContext, Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import "../../../../styles/network_tools.css";
import { icon, toast } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
import { commandDetail } from "../../../data";
import { confirmAction } from "../../../overlays";
import { button, copyChip, field, pill } from "../../../widgets";
import { cardHead, reason, stepList } from "../kit";
import { PATHS } from "../words";
import { changesByHand, commandSteps, sourceWords, unsupportedWords } from "./port_words";

const TOOLS_API = "/api/network/tools";
const PROBE_MILLISECONDS = 300;
// The card's rules come with it, on the SSH page's first visit, and the page waits for them.

const portOf = (text: string) => (/^\d{1,5}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= 65535 ? Number(text) : null);

type Run = { phase: "running" | "done"; id: string; from: string; to: number; exitCode?: number | null };

export function PortCard({
  context: { activity, tools },
  reading,
  reach,
  preset,
  ref,
}: {
  context: AppContext;
  reading: Wire.SshPort;
  reach: { user: string; address: string };
  preset: Preset;
  ref: Ref<HTMLElement>;
}) {
  const [fallback, setFallback] = useState<number | null>(null);
  const [input, setInput] = useState<string>();
  const [starting, setStarting] = useState(false);
  const [run, setRun] = useState<Run>();
  useEffect(() => {
    commandDetail(PATHS.changePort).then(
      ({ parameters }) => setFallback(Number(parameters?.find(spec => spec.name === "port")?.default) || null),
      () => {},
    );
  }, []);
  useEffect(() => {
    if (portOf(preset.port ?? "")) setInput(preset.port);
  }, [preset]);
  const usable = reading.supported && reading.installed;
  const current = reading.ports;
  const shown = current[0];
  const value = input ?? (fallback && !current.includes(fallback) ? String(fallback) : "");
  const port = portOf(value);
  const same = port !== null && current.includes(port);
  const probe = useProbe(usable && !same ? port : null, PROBE_MILLISECONDS, (port, signal) =>
    request<Wire.PortProbe>("GET", `${TOOLS_API}/port?port=${port}`, undefined, signal).catch(() => ({ port, listening: null })),
  )?.data;
  const busy = starting || run?.phase === "running";
  const suggestions = (
    [
      [fallback, "the command's default"],
      [22, "the standard port"],
    ] as [number | null, string][]
  ).filter((entry): entry is [number, string] => entry[0] !== null && !current.includes(entry[0]));
  const [tone, glyph, text] =
    value.trim() === ""
      ? ["", "info", "Type the port SSH should listen on, from 1 to 65535."]
      : port === null
        ? ["bad", "alert", "A port is a whole number from 1 to 65535."]
        : same
          ? ["warn", "info", `SSH already listens on ${port}. Nothing would change.`]
          : probe?.port !== port
            ? ["", "info", `Checking whether port ${port} is free…`]
            : probe.listening === null
              ? ["", "info", `This page could not check whether ${port} is free. The command checks it before it changes anything.`]
              : probe.listening
                ? ["bad", "alert", `Something on this machine already answers on ${port}. Pick another port, or stop that program first.`]
                : ["good", "check", `Nothing on this machine answers on ${port}, so it is free to use.`];
  const shownPort = port ?? fallback ?? "the new port";
  const disabled = busy || port === null || same || !probe || probe.listening === true;

  function outcome() {
    if (run?.phase !== "done") return null;
    const { id } = run;
    const moved = current.includes(run.to);
    const text = moved
      ? `SSH now listens on port ${run.to}${run.from ? `, where it listened on ${run.from}` : ""}. Other machines have to ask for the new port from now on.`
      : run.exitCode === 0
        ? `The command ended without an error, but the settings still name ${current.join(", ") || "another port"}. The Activity panel has what it said.`
        : "The port did not change. The Activity panel has what the command said and, when one of its checks failed, the command that puts it right.";
    return (
      <p className={`network-warp-outcome ${moved ? "good" : "bad"}`}>
        {icon(moved ? "check" : "alert", 16)}
        <span>{text}</span>
        {button({ label: "Show the run", small: true, tone: "ghost", onclick: () => activity.reveal(id) })}
      </p>
    );
  }

  async function submit() {
    if (disabled) return;
    const from = current.join(", ");
    const agreed = await confirmAction({
      title: from ? `Move SSH from port ${from} to ${port}?` : `Move SSH to port ${port}?`,
      body: `This rewrites the SSH server's settings and restarts it. After that, machines reach this one on port ${port} only${from ? `, and connections to ${from} are refused` : ""}. Saved hosts and port forwards that name the old port stop working until you change them, and a router or cloud firewall that lets only the old port through will shut you out. ${reading.root ? "" : "The command asks for your password in a box on this page."}`.trim(),
      confirm: "Change the port",
      tone: "danger",
    });
    if (!agreed) return;
    setStarting(true);
    try {
      // Interactive, so the password can be typed where sudo asks for it.
      const task = await activity.start({
        title: `Move SSH to port ${port}`,
        emoji: "🔌",
        arguments: [...PATHS.changePort.split(" "), "--port", String(port)],
        interactive: true,
        reveal: true,
      });

      const running = { id: task.id, from, to: port };
      setRun({ ...running, phase: "running" });
      const ended = await task.done;
      setRun({ ...running, phase: "done", exitCode: ended.exit_code });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    } finally {
      setStarting(false);
    }
  }

  return (
    <section className="network-card network-sshport" ref={ref}>
      {cardHead("The port SSH listens on", !reading.supported ? pill("Linux only") : reading.wsl && pill("Inside WSL", "accent"))}
      <div className="network-sshport-now">
        {!reading.supported ? (
          reason(unsupportedWords(reading.system))
        ) : !reading.installed ? (
          reason("No SSH server is installed on this machine, so there is no port to move yet. Switch SSH on first, in the card above.")
        ) : (
          <>
            <div className="network-sshport-number">
              <span className="overline">{current.length > 1 ? "Ports now" : "Port now"}</span>
              <strong className={current.length ? "" : "dim"}>{current.length ? current.join(", ") : "Unknown"}</strong>
            </div>
            <div className="network-sshport-facts">
              {sourceWords(reading).map(text => (
                <p key={text}>{text}</p>
              ))}
              {shown && reach.user && reach.address && (
                <p className="network-hero-hint">
                  From another machine on this network: {copyChip(`ssh ${shown === 22 ? "" : `-p ${shown} `}${reach.user}@${reach.address}`)}
                </p>
              )}
            </div>
          </>
        )}
      </div>
      {outcome()}
      {usable && (
        <div className="network-sshport-form">
          <div className="network-sshport-move">
            {field(
              "Move it to port",
              <input
                className="text-input"
                inputMode="numeric"
                value={value}
                placeholder={String(fallback ?? "")}
                onChange={e => setInput(e.target.value)}
                aria-label="New port"
              />,
            )}
            <div className="chip-row">
              {suggestions.map(([number, label]) => (
                <button className="chip-button" type="button" key={label} aria-pressed={port === number} onClick={() => setInput(String(number))}>
                  <span>
                    {number}, {label}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <p className={"network-sshport-verdict " + tone}>
            {icon(glyph, 14)}
            <span>{text}</span>
          </p>
          <div className="network-sshport-plan">
            <div>
              <h3>What the command does</h3>
              {stepList(commandSteps(reading, shownPort))}
            </div>
            <div>
              <h3>What you change yourself</h3>
              <ul className="network-sshport-hand">
                {changesByHand(reading, shownPort, reach).map(({ title, detail, chips = [], link }) => (
                  <li key={title}>
                    <strong>{title}</strong>
                    <span>{detail}</span>
                    {chips.map(text => (
                      <Fragment key={text}>{copyChip(text)}</Fragment>
                    ))}
                    {link && (
                      <a className="link" href={link.href}>
                        {link.label}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
      <div className="network-card-actions">
        {button({
          label: "All options",
          glyph: "sliders",
          title: "The command's own form",
          onclick: () => tools.open(PATHS.changePort, { plain: true }),
        })}
        {usable && (
          <button className="btn primary" disabled={disabled} onClick={submit} type="button">
            {icon("sliders", 16)}
            <span>{busy ? "Changing…" : port && !same ? `Change the port to ${port}` : "Change the port"}</span>
          </button>
        )}
      </div>
    </section>
  );
}
