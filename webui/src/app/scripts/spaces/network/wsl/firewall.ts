import type { Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { debounce, h, icon } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { button, copyChip, field, pill, skeleton, textBox } from "../../../widgets";
import { fill, reason } from "../kit";
import { TOOLS_API, WSL_PATHS, blockedHere, elsewhereNote, runTool, toolFrame, verdictLine, type WslCard } from "./kit";

const CHECK_MILLISECONDS = 300;

// Open firewall ports for WSL: `devops network device open-wsl-port`. The card lists the rules the command made before, checks what is
// typed with the command's own reading of it, and says which rule it will add. `reload` reads the page again after a run.
export function createFirewallCard({ activity, tools, reload }: WslCard) {
  let overview: Wire.WslOverview | null = null;
  let rules: Wire.WindowsSide["rules"] | undefined;
  let spec: Wire.PortSpec | {ok: false; failed: string; problem?: never} | null = null;
  let ticket = 0;
  let busy = false;

  const frame = toolFrame({ title: "Open firewall ports for WSL", needs: "windows", tools, path: WSL_PATHS.open, about: "Adds a rule to Windows Firewall that lets other devices connect to these ports. Without it, a port that is passed on to WSL answers on this machine only." });
  const list = h("ul", { class: "network-wsl-list" }, skeleton(2, "row"));
  const box = textBox("", { placeholder: "8080, 3000-3005, 443", "aria-label": "Ports to open", oninput: () => changed() });
  const verdict = verdictLine();
  const parts = h("div", { class: "chip-row network-wsl-parts" });
  const go = button({ label: "Open the ports", glyph: "shield", tone: "primary", onclick: submit });
  const held = h("div", { class: "network-wsl-held" }, h("h3", { class: "network-wsl-sub", text: "Rules this tool made" }), list);
  frame.body.append(held, h("div", { class: "network-wsl-entry" }, field("Ports to open", box, "Single ports and ranges, with commas between them."), parts, verdict.element));
  frame.actions.append(go);

  const here = () => overview?.side === "windows";
  const twin = () => spec?.ok && (rules ?? []).find((rule) => rule.name === (spec?.ok ? spec.rule : null));

  function paintList() {
    if (rules === undefined) return;
    if (rules === null) return fill(list, h("li", {}, reason("Windows did not list its firewall rules. PowerShell could not be reached from here.")));
    if (rules.length === 0) return fill(list, h("li", { class: "network-wsl-none", text: "No rule made by this tool yet." }));
    fill(
      list,
      rules.map((rule) => h("li", { class: "network-wsl-row" }, icon("shield", 16), h("strong", { text: `Ports ${rule.ports}` }), h("span", { class: "spacer" }), pill(rule.enabled ? "Lets connections in" : "Switched off", rule.enabled ? "good" : ""), copyChip(`Remove-NetFirewallRule -DisplayName '${rule.name}'`, "Copy the line that removes it"))),
    );
  }

  function paint() {
    if (overview === null) return;
    const blocked = blockedHere("windows", overview.side);
    frame.setSide(overview.side);
    // A machine without Windows has no such list.
    held.hidden = !["wsl", "windows"].includes(overview.side);
    paintList();
    parts.replaceChildren(...(spec?.ok ? spec.parts.map((part) => pill(part, "accent")) : []));
    if (box.value.trim() === "") verdict.set("", "info", "Type the ports other devices should reach.");
    else if (spec === null) verdict.set("", "info", "Checking the ports…");
    else if ("failed" in spec) verdict.set("", "info", `The ports could not be checked here: ${spec.failed}`);
    else if (!spec.ok) verdict.set("bad", "alert", spec.problem || "Type at least one port.");
    else if (twin()) verdict.set("warn", "info", `A rule for exactly these ports exists already. Running this again adds a second one with the same name, ${spec.rule}.`);
    else verdict.set("good", "check", `${spec.count === 1 ? "One port" : `${spec.count.toLocaleString()} ports`}. The rule will be named ${spec.rule}.`);
    fill(
      frame.notes,
      blocked && elsewhereNote(blocked, overview.side === "wsl" && `stackops ${WSL_PATHS.open} ${spec?.ok ? spec.parts.join(",") : "8080"}`),
      !blocked && reason("StackOps has to be running as Administrator, or Windows refuses the rule."),
      !blocked && reason("The rule lets TCP connections in on every network this machine joins, public ones included. A rule is taken away again in a PowerShell started as Administrator, with the line beside it in the list above."),
    );
    box.disabled = Boolean(blocked) && overview.side !== "wsl";
    go.querySelector("span")!.textContent = busy ? "Opening…" : spec?.ok ? (spec.count === 1 ? `Open port ${spec.parts[0]}` : `Open ${spec.count.toLocaleString()} ports`) : "Open the ports";
    go.disabled = busy || Boolean(blocked) || !spec?.ok;
  }

  const check = debounce(async () => {
    const mine = (ticket += 1);
    const answer = await request<Wire.PortSpec>("GET", `${TOOLS_API}/wsl/ports?ports=${encodeURIComponent(box.value)}`).catch((error: Error) => ({ ok: false as const, failed: error.message }));
    if (mine !== ticket) return;
    spec = answer;
    paint();
  }, CHECK_MILLISECONDS);

  function changed() {
    spec = null;
    ticket += 1;
    paint();
    if (box.value.trim() !== "") check();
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
    busy = true;
    paint();
    const fine = await runTool({
      activity, frame, title: `Open firewall ports ${named}`, emoji: "🔥", runArguments: [...WSL_PATHS.open.split(" "), spec.parts.join(",")],
      good: `Windows Firewall now lets connections in on ${named}.`,
      bad: "The rule was not added. The Activity panel has what Windows said. It refuses when StackOps is not running as Administrator.",
    });
    busy = false;
    if (fine) box.value = "";
    spec = null;
    reload();
  }

  return {
    element: frame.element,
    paint(next: { overview: Wire.WslOverview; rules?: Wire.FirewallRule[] | null }) {
      ({ overview, rules } = next);
      paint();
    },
    adopt(preset: Preset) {
      if (!preset?.ports) return;
      box.value = String(preset.ports);
      changed();
    },
    focus() {
      frame.element.scrollIntoView({ block: "start", behavior: "smooth" });
      if (!box.disabled) box.focus({ preventScroll: true });
    },
  };
}
