import { useEffect, useState } from "react";
import { useProbe } from "../../load";
import type { Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
import { button, copyChip, field, pill, skeleton } from "../../../widgets";
import { reason } from "../kit";
import { TOOLS_API, WSL_PATHS, blockedHere, elsewhereNote, useTool, ToolFrame, verdictLine, type WslCard } from "./kit";

const PROBE_MILLISECONDS = 300;
const portOf = (text: string) => (/^\d{1,5}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= 65535 ? Number(text) : null);
// The line of the command's own script that takes a binding away again (`cli_device.bind_wsl_port`).
const undoLine = (port: number) => `netsh.exe interface portproxy delete v4tov4 listenport=${port} listenaddress=0.0.0.0`;

// Reach a WSL port from Windows: `devops network device bind-wsl-port`. The card lists the ports Windows passes on already, marks the
// ones that still point at an address WSL no longer has, and binds one more. `reload` reads the page again after a run.
export function BindCard({
  activity,
  tools,
  overview,
  ref,
  bindings,
  preset,
}: WslCard & {
  bindings?: Wire.WindowsSide["bindings"];
  preset: Preset;
}) {
  const { busy, outcome, runTool } = useTool(activity);
  const blocked = blockedHere("wsl", overview.side);
  const [value, setValue] = useState("");
  useEffect(() => {
    if (preset.port) setValue(preset.port);
  }, [preset]);
  const port = portOf(value);
  const probe = useProbe(blocked ? null : port, PROBE_MILLISECONDS, (port, signal) =>
    request<Wire.PortProbe>("GET", `${TOOLS_API}/port?port=${port}`, undefined, signal).catch(() => ({ port, listening: null })),
  )?.data;
  const here = () => overview?.side === "wsl";
  // Whether a binding leads to the address WSL has now. Only WSL knows its address, so on the Windows side this stays unknown.
  const standingOf = (binding: Wire.PortBinding) =>
    !here() || !overview?.address ? "" : binding.connect_address === overview.address ? "current" : "stale";
  const boundOn = (port: number | null) => (bindings ?? []).find(binding => binding.listen_port === port);

  const node = (glyph: string, title: string, detail: string, side: string) => (
    <div className={`network-fwd-node ${side}`}>
      {icon(glyph, 20)}
      <strong>{title}</strong>
      <code>{detail}</code>
    </div>
  );
  const bound = port === null ? undefined : boundOn(port);
  const standing = bound ? standingOf(bound) : "";

  function verdict() {
    if (value.trim() === "") return verdictLine("", "info", "Type the port a server inside WSL listens on.");
    if (port === null) return verdictLine("bad", "alert", "A port is a whole number from 1 to 65535.");
    if (standing === "current") return verdictLine("", "info", `Port ${port} reaches this WSL already. Binding it again changes nothing.`);
    if (standing === "stale")
      return verdictLine("warn", "info", `Port ${port} is bound to an address WSL no longer has. Binding it again puts that right.`);
    if (!here())
      return verdictLine(
        "",
        "info",
        overview.side === "windows"
          ? `The line below binds port ${port} when it is run inside WSL.`
          : "There is nothing to bind the port to on this machine.",
      );
    if (probe?.port !== port) return verdictLine("", "info", `Looking for a server on port ${port}…`);
    if (probe.listening === null) return verdictLine("", "info", `This page could not tell whether something inside WSL answers on ${port}.`);
    if (probe.listening) return verdictLine("good", "check", `Something inside WSL answers on ${port}, so the binding has a server to reach.`);
    return verdictLine("warn", "info", `Nothing inside WSL answers on ${port} yet. You can bind it now and start the server later.`);
  }

  async function bind(port: number | null) {
    if (busy || port === null || !here()) return;
    await runTool({
      title: `Bind WSL port ${port} to Windows`,
      emoji: "🔌",
      runArguments: [...WSL_PATHS.bind.split(" "), String(port)],
      good: `Windows now passes port ${port} on to WSL.`,
      bad: `Port ${port} was not bound. The Activity panel has what Windows said. When it speaks of elevation, WSL was not started as Administrator.`,
    });
  }

  return (
    <ToolFrame
      ref={ref}
      tools={tools}
      path={WSL_PATHS.bind}
      side={overview.side}
      title="Reach a WSL port from Windows"
      needs="wsl"
      about="Windows listens on the port and passes every connection on to the same port inside WSL. A server in WSL then answers at this machine's own address, for Windows and for other devices on the network."
      outcome={outcome}
      glyph="plug"
      onRun={() => bind(port)}
      label={busy ? "Binding…" : port ? `Bind port ${port}` : "Bind the port"}
      disabled={busy || Boolean(blocked) || port === null}
      notes={
        <>
          {blocked && elsewhereNote(blocked, overview.side === "windows" && `stackops ${WSL_PATHS.bind} ${port ?? "8080"}`)}
          {!blocked &&
            reason(
              "Windows takes this only from a WSL terminal that was started as Administrator. If the run says the operation needs elevation, start StackOps from such a terminal.",
            )}
          {!blocked &&
            reason("WSL gets a new address when it restarts, and a binding keeps pointing at the old one. Bind the port again after a restart.")}
          {!blocked && (
            <p className="network-reason">
              {icon("info", 14)}
              <span>StackOps has no command that takes a binding away. In the same kind of terminal:</span>
              {copyChip(undoLine(port ?? 8080))}
            </p>
          )}
        </>
      }
    >
      <div className="network-fwd-map network-wsl-map">
        {node("globe", "Other devices", "on your network", "there")}
        <div className="network-fwd-wire">
          <i />
        </div>
        {node("monitor", "Windows", `port ${port ?? "?"}`, "here")}
        <div className="network-fwd-wire">
          <i />
        </div>
        {node("terminal", overview.distribution || "WSL", `${overview.address || "its address"}:${port ?? "?"}`, "there")}
      </div>
      {["wsl", "windows"].includes(overview.side) && (
        <div className="network-wsl-held">
          <h3 className="network-wsl-sub">Ports Windows passes on now</h3>
          <ul className="network-wsl-list">
            {bindings === undefined ? (
              skeleton(2, "row")
            ) : bindings === null ? (
              <li>{reason("Windows did not say which ports it passes on. Its netsh tool could not be reached from here.")}</li>
            ) : !bindings.length ? (
              <li className="network-wsl-none">No port is passed on yet.</li>
            ) : (
              bindings.map(binding => {
                const standing = standingOf(binding);
                return (
                  <li key={binding.listen_port} className={`network-wsl-row ${standing}`}>
                    {icon("monitor", 16)}
                    <strong>{`Windows port ${binding.listen_port}`}</strong>
                    {icon("arrow", 14)}
                    {copyChip(`${binding.connect_address}:${binding.connect_port}`)}
                    <span className="spacer" />
                    {standing === "current" && pill("Reaches this WSL", "good")}
                    {standing === "stale" && pill("Points at an old address", "warn")}
                    {standing === "stale" &&
                      button({
                        label: "Bind again",
                        glyph: "refresh",
                        small: true,
                        title: `Points port ${binding.listen_port} at the address WSL has now`,
                        onclick: () => bind(binding.listen_port),
                      })}
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
      <div className="network-wsl-entry">
        {field(
          "Port inside WSL",
          <input
            className="text-input"
            value={value}
            disabled={!!blocked && overview.side !== "windows"}
            inputMode="numeric"
            placeholder="8080"
            onChange={e => setValue(e.target.value)}
          />,
        )}
        {verdict()}
      </div>
    </ToolFrame>
  );
}
