import type { Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { debounce, h, icon } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
import { button, copyChip, field, pill, skeleton, textBox } from "../../../widgets";
import { fill, reason } from "../kit";
import { TOOLS_API, WSL_PATHS, blockedHere, elsewhereNote, runTool, toolFrame, verdictLine, type WslCard } from "./kit";

const PROBE_MILLISECONDS = 300;
const portOf = (text: string) => (/^\d{1,5}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= 65535 ? Number(text) : null);
// The line of the command's own script that takes a binding away again (`cli_device.bind_wsl_port`).
const undoLine = (port: number) => `netsh.exe interface portproxy delete v4tov4 listenport=${port} listenaddress=0.0.0.0`;

// Reach a WSL port from Windows: `devops network device bind-wsl-port`. The card lists the ports Windows passes on already, marks the
// ones that still point at an address WSL no longer has, and binds one more. `reload` reads the page again after a run.
export function createBindCard({ activity, tools, reload }: WslCard) {
  let overview: Wire.WslOverview | null = null;
  let bindings: Wire.WindowsSide["bindings"] | undefined;
  let probe: {port: number; listening: boolean | null} | null = null;
  let ticket = 0;
  let busy = false;

  const frame = toolFrame({ title: "Reach a WSL port from Windows", needs: "wsl", tools, path: WSL_PATHS.bind, about: "Windows listens on the port and passes every connection on to the same port inside WSL. A server in WSL then answers at this machine's own address, for Windows and for other devices on the network." });
  const picture = h("div", { class: "network-fwd-map network-wsl-map" });
  const list = h("ul", { class: "network-wsl-list" }, skeleton(2, "row"));
  const box = textBox("", { inputmode: "numeric", placeholder: "8080", "aria-label": "Port to bind", oninput: () => changed() });
  const verdict = verdictLine();
  const go = button({ label: "Bind the port", glyph: "plug", tone: "primary", onclick: () => bind(portOf(box.value)) });
  const held = h("div", { class: "network-wsl-held" }, h("h3", { class: "network-wsl-sub", text: "Ports Windows passes on now" }), list);
  frame.body.append(picture, held, h("div", { class: "network-wsl-entry" }, field("Port inside WSL", box), verdict.element));
  frame.actions.append(go);

  const here = () => overview?.side === "wsl";
  // Whether a binding leads to the address WSL has now. Only WSL knows its address, so on the Windows side this stays unknown.
  const standingOf = (binding: Wire.PortBinding) => (!here() || !overview?.address ? "" : binding.connect_address === overview.address ? "current" : "stale");
  const boundOn = (port: number | null) => (bindings ?? []).find((binding) => binding.listen_port === port);

  function paintList() {
    if (bindings === undefined) return;
    if (bindings === null) return fill(list, h("li", {}, reason("Windows did not say which ports it passes on. Its netsh tool could not be reached from here.")));
    if (bindings.length === 0) return fill(list, h("li", { class: "network-wsl-none", text: "No port is passed on yet." }));
    fill(
      list,
      bindings.map((binding) => {
        const standing = standingOf(binding);
        return h(
          "li",
          { class: `network-wsl-row ${standing}` },
          icon("monitor", 16),
          h("strong", { text: `Windows port ${binding.listen_port}` }),
          icon("arrow", 14),
          copyChip(`${binding.connect_address}:${binding.connect_port}`),
          h("span", { class: "spacer" }),
          standing === "current" && pill("Reaches this WSL", "good"),
          standing === "stale" && pill("Points at an old address", "warn"),
          standing === "stale" && button({ label: "Bind again", glyph: "refresh", small: true, title: `Points port ${binding.listen_port} at the address WSL has now`, onclick: () => bind(binding.listen_port) }),
        );
      }),
    );
  }

  function paint() {
    if (overview === null) return;
    const port = portOf(box.value);
    const blocked = blockedHere("wsl", overview.side);
    frame.setSide(overview.side);
    // A machine without Windows has no such list.
    held.hidden = !["wsl", "windows"].includes(overview.side);
    const node = (glyph: string, title: string, detail: string, side: string) => h("div", { class: `network-fwd-node ${side}` }, icon(glyph, 20), h("strong", { text: title }), h("code", { text: detail }));
    picture.replaceChildren(node("globe", "Other devices", "on your network", "there"), h("div", { class: "network-fwd-wire" }, h("i")), node("monitor", "Windows", `port ${port ?? "?"}`, "here"), h("div", { class: "network-fwd-wire" }, h("i")), node("terminal", overview.distribution || "WSL", `${overview.address || "its address"}:${port ?? "?"}`, "there"));
    paintList();
    const bound = port === null ? undefined : boundOn(port);
    const standing = bound ? standingOf(bound) : "";
    if (box.value.trim() === "") verdict.set("", "info", "Type the port a server inside WSL listens on.");
    else if (port === null) verdict.set("bad", "alert", "A port is a whole number from 1 to 65535.");
    else if (standing === "current") verdict.set("", "info", `Port ${port} reaches this WSL already. Binding it again changes nothing.`);
    else if (standing === "stale") verdict.set("warn", "info", `Port ${port} is bound to an address WSL no longer has. Binding it again puts that right.`);
    else if (!here()) verdict.set("", "info", overview.side === "windows" ? `The line below binds port ${port} when it is run inside WSL.` : "There is nothing to bind the port to on this machine.");
    else if (probe?.port !== port) verdict.set("", "info", `Looking for a server on port ${port}…`);
    else if (probe.listening === null) verdict.set("", "info", `This page could not tell whether something inside WSL answers on ${port}.`);
    else if (probe.listening) verdict.set("good", "check", `Something inside WSL answers on ${port}, so the binding has a server to reach.`);
    else verdict.set("warn", "info", `Nothing inside WSL answers on ${port} yet. You can bind it now and start the server later.`);
    fill(
      frame.notes,
      blocked && elsewhereNote(blocked, overview.side === "windows" && `stackops ${WSL_PATHS.bind} ${port ?? "8080"}`),
      !blocked && reason("Windows takes this only from a WSL terminal that was started as Administrator. If the run says the operation needs elevation, start StackOps from such a terminal."),
      !blocked && reason("WSL gets a new address when it restarts, and a binding keeps pointing at the old one. Bind the port again after a restart."),
      !blocked && h("p", { class: "network-reason" }, icon("info", 14), h("span", { text: "StackOps has no command that takes a binding away. In the same kind of terminal:" }), copyChip(undoLine(port ?? 8080))),
    );
    box.disabled = Boolean(blocked) && overview.side !== "windows";
    go.querySelector("span")!.textContent = busy ? "Binding…" : port ? `Bind port ${port}` : "Bind the port";
    go.disabled = busy || Boolean(blocked) || port === null;
  }

  const check = debounce(async () => {
    const mine = (ticket += 1);
    const port = portOf(box.value);
    if (port === null || !here()) return;
    const answer = await request<Wire.PortProbe>("GET", `${TOOLS_API}/port?port=${port}`).catch(() => ({ port, listening: null }));
    if (mine !== ticket) return;
    probe = answer;
    paint();
  }, PROBE_MILLISECONDS);

  function changed() {
    probe = null;
    ticket += 1;
    paint();
    check();
  }

  async function bind(port: number | null) {
    if (busy || port === null || !here()) return;
    busy = true;
    paint();
    await runTool({
      activity, frame, title: `Bind WSL port ${port} to Windows`, emoji: "🔌", runArguments: [...WSL_PATHS.bind.split(" "), String(port)],
      good: `Windows now passes port ${port} on to WSL.`,
      bad: `Port ${port} was not bound. The Activity panel has what Windows said. When it speaks of elevation, WSL was not started as Administrator.`,
    });
    busy = false;
    reload();
  }

  return {
    element: frame.element,
    paint(next: { overview: Wire.WslOverview; bindings?: Wire.PortBinding[] | null }) {
      ({ overview, bindings } = next);
      paint();
      if (probe === null) check();
    },
    adopt(preset: Preset) {
      if (portOf(String(preset?.port ?? "")) === null) return;
      box.value = String(preset.port);
      changed();
    },
    focus() {
      frame.element.scrollIntoView({ block: "start", behavior: "smooth" });
      if (!box.disabled) box.focus({ preventScroll: true });
    },
  };
}
