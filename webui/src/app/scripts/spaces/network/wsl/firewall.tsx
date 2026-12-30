import { useEffect, useState } from "react";
import { useProbe } from "../../load";
import type { Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { copyChip, field, pill, skeleton } from "../../../widgets";
import { reason } from "../kit";
import { TOOLS_API, WSL_PATHS, blockedHere, elsewhereNote, useTool, ToolFrame, verdictLine, type WslCard } from "./kit";

const CHECK_MILLISECONDS = 300;

// Open firewall ports for WSL: `devops network device open-wsl-port`. The card lists the rules the command made before, checks what is
// typed with the command's own reading of it, and says which rule it will add. `reload` reads the page again after a run.
export function FirewallCard({
  activity,
  tools,
  overview,
  ref,
  rules,
  preset,
}: WslCard & {
  rules?: Wire.WindowsSide["rules"];
  preset: Preset;
}) {
  const { busy, outcome, runTool } = useTool(activity);
  const blocked = blockedHere("windows", overview.side);
  const [value, setValue] = useState("");
  useEffect(() => {
    if (preset.ports) setValue(preset.ports);
  }, [preset]);
  const check = useProbe(value.trim() || null, CHECK_MILLISECONDS, (ports, signal) =>
    request<Wire.PortSpec>("GET", `${TOOLS_API}/wsl/ports?ports=${encodeURIComponent(ports)}`, undefined, signal),
  );
  const spec = check?.data;
  const here = () => overview?.side === "windows";
  const twin = () => spec?.ok && (rules ?? []).find(rule => rule.name === (spec?.ok ? spec.rule : null));

  function verdict() {
    if (value.trim() === "") return verdictLine("", "info", "Type the ports other devices should reach.");
    if (check?.error) return verdictLine("", "info", check.error.message);
    if (!spec) return verdictLine("", "info", "Checking the ports…");
    if (!spec.ok) return verdictLine("bad", "alert", spec.problem || "Type at least one port.");
    if (twin())
      return verdictLine(
        "warn",
        "info",
        `A rule for exactly these ports exists already. Running this again adds a second one with the same name, ${spec.rule}.`,
      );
    return verdictLine(
      "good",
      "check",
      `${spec.count === 1 ? "One port" : `${spec.count.toLocaleString()} ports`}. The rule will be named ${spec.rule}.`,
    );
  }

  async function submit() {
    if (busy || !spec?.ok || !here()) return;
    const named = spec.parts.join(", ");
    const agreed = await confirmAction({
      title: `Let other devices reach ${spec.count === 1 ? `port ${named}` : `ports ${named}`}?`,
      body: `This adds the rule ${spec.rule} to Windows Firewall. From then on any device on a network this machine joins can connect to ${spec.count === 1 ? "that port" : "those ports"}, on public networks too, for as long as the rule exists.`,
      confirm: "Open the firewall",
    });
    if (!agreed) return;
    const fine = await runTool({
      title: `Open firewall ports ${named}`,
      emoji: "🔥",
      runArguments: [...WSL_PATHS.open.split(" "), spec.parts.join(",")],
      good: `Windows Firewall now lets connections in on ${named}.`,
      bad: "The rule was not added. The Activity panel has what Windows said. It refuses when StackOps is not running as Administrator.",
    });
    if (fine) setValue("");
  }

  return (
    <ToolFrame
      ref={ref}
      tools={tools}
      path={WSL_PATHS.open}
      side={overview.side}
      title="Open firewall ports for WSL"
      needs="windows"
      about="Adds a rule to Windows Firewall that lets other devices connect to these ports. Without it, a port that is passed on to WSL answers on this machine only."
      outcome={outcome}
      glyph="shield"
      onRun={submit}
      label={
        busy
          ? "Opening…"
          : spec?.ok
            ? spec.count === 1
              ? `Open port ${spec.parts[0]}`
              : `Open ${spec.count.toLocaleString()} ports`
            : "Open the ports"
      }
      disabled={busy || Boolean(blocked) || !spec?.ok}
      notes={
        <>
          {blocked && elsewhereNote(blocked, overview.side === "wsl" && `stackops ${WSL_PATHS.open} ${spec?.ok ? spec.parts.join(",") : "8080"}`)}
          {!blocked && reason("StackOps has to be running as Administrator, or Windows refuses the rule.")}
          {!blocked &&
            reason(
              "The rule lets TCP connections in on every network this machine joins, public ones included. A rule is taken away again in a PowerShell started as Administrator, with the line beside it in the list above.",
            )}
        </>
      }
    >
      {["wsl", "windows"].includes(overview.side) && (
        <div className="network-wsl-held">
          <h3 className="network-wsl-sub">Rules this tool made</h3>
          <ul className="network-wsl-list">
            {rules === undefined ? (
              skeleton(2, "row")
            ) : rules === null ? (
              <li>{reason("Windows did not list its firewall rules. PowerShell could not be reached from here.")}</li>
            ) : !rules.length ? (
              <li className="network-wsl-none">No rule made by this tool yet.</li>
            ) : (
              rules.map(rule => (
                <li key={rule.name} className="network-wsl-row">
                  {icon("shield", 16)}
                  <strong>{`Ports ${rule.ports}`}</strong>
                  <span className="spacer" />
                  {pill(rule.enabled ? "Lets connections in" : "Switched off", rule.enabled ? "good" : "")}
                  {copyChip(`Remove-NetFirewallRule -DisplayName '${rule.name}'`, "Copy the line that removes it")}
                </li>
              ))
            )}
          </ul>
        </div>
      )}
      <div className="network-wsl-entry">
        {field(
          "Ports to open",
          <input
            className="text-input"
            value={value}
            disabled={!!blocked && overview.side !== "wsl"}
            placeholder="8080, 3000-3005, 443"
            onChange={e => setValue(e.target.value)}
          />,
          "Single ports and ranges, with commas between them.",
        )}
        {spec?.ok && (
          <div className="chip-row network-wsl-parts">
            {spec.parts.map(part => (
              <span key={part} className="pill accent">
                {part}
              </span>
            ))}
          </div>
        )}
        {verdict()}
      </div>
    </ToolFrame>
  );
}
