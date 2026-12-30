import type { AppContext, Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import "../../../../styles/network_tools.css";
import { debounce, h, icon, toast } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
import { commandDetail } from "../../../data";
import { confirmAction } from "../../../overlays";
import { button, copyChip, field, pill, skeleton, textBox } from "../../../widgets";
import { card, cardHead, fill, reason, stepList } from "../kit";
import { PATHS } from "../words";
import { changesByHand, commandSteps, sourceWords, unsupportedWords } from "./port_words";
import { restartOffer } from "../../../server_restart";

const TOOLS_API = "/api/network/tools";
const PROBE_MILLISECONDS = 300;
// The card's rules come with it, on the SSH page's first visit, and the page waits for them.

const portOf = (text: string) => (/^\d{1,5}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= 65535 ? Number(text) : null);

// The port the SSH server listens on, and moving it: `devops network ssh change-port` as a part of the SSH page. What the card shows is read
// without administrator rights. The change itself runs as a task to watch, because the command asks sudo for the password itself.
export function createPortCard({ activity, tools, onChanged }: Pick<AppContext, "activity" | "tools"> & { onChanged: () => void }) {
  let reading: Wire.SshPort | null = null;
  let reach = { user: "", address: "" };
  let fallback: number | null = null;
  let probe: { port: number; listening: boolean | null } | null = null;
  let ticket = 0;
  let starting = false;
  let run: { phase: "running" | "done"; id: string; from: string; to: number; exitCode?: number | null } | null = null;
  let touched = false;

  const state = h("span");
  const now = h("div", { class: "network-sshport-now" }, skeleton(1, "row"));
  const box = textBox("", { inputmode: "numeric", placeholder: "2222", "aria-label": "New port", oninput: () => changed(true) });
  const picks = h("div", { class: "chip-row" });
  const verdict = h("p", { class: "network-sshport-verdict" });
  const plan = h("div", { class: "network-sshport-plan" });
  const outcome = h("div");
  const go = button({ label: "Change the port", glyph: "sliders", tone: "primary", onclick: submit });
  const form = h("div", { class: "network-sshport-form" }, h("div", { class: "network-sshport-move" }, field("Move it to port", box), picks), verdict, plan);
  // The command's own form stays within reach on every system, also where the card itself has nothing to offer.
  const actions = h("div", { class: "network-card-actions" }, button({ label: "All options", glyph: "sliders", title: "The command's own form", onclick: () => tools.open(PATHS.changePort, { plain: true }) }), go);
  const element = card({ class: "network-sshport" }, cardHead("The port SSH listens on", state), now, outcome, form, actions);

  const current = () => reading?.ports ?? [];
  const typed = () => portOf(box.value);

  function paintNow() {
    if (!reading) return;
    if (!reading.supported) {
      state.replaceChildren(pill("Linux only", ""));
      return fill(now, reason(unsupportedWords(reading.system)));
    }
    state.replaceChildren(...(reading.wsl ? [pill("Inside WSL", "accent")] : []));
    if (!reading.installed) return fill(now, reason("No SSH server is installed on this machine, so there is no port to move yet. Switch SSH on first, in the card above."));
    const words = sourceWords(reading);
    const shown = current()[0];
    fill(
      now,
      h("div", { class: "network-sshport-number" }, h("span", { class: "overline", text: current().length > 1 ? "Ports now" : "Port now" }), h("strong", { class: current().length ? "" : "dim", text: current().length ? current().join(", ") : "Unknown" })),
      h(
        "div",
        { class: "network-sshport-facts" },
        words.map((text) => h("p", { text })),
        shown && reach.user && reach.address && h("p", { class: "network-hero-hint" }, "From another machine on this network: ", copyChip(`ssh ${shown === 22 ? "" : `-p ${shown} `}${reach.user}@${reach.address}`)),
      ),
    );
  }

  function paintForm() {
    if (!reading) return;
    const usable = reading.supported && reading.installed;
    form.hidden = !usable;
    go.hidden = !usable;
    if (!usable) return;
    const port = typed();
    const busy = starting || run?.phase === "running";
    const suggestions = ([[fallback, "the command's default"], [22, "the standard port"]] as [number | null, string][]).filter((entry): entry is [number, string] => entry[0] !== null && !current().includes(entry[0]));
    picks.replaceChildren(...suggestions.map(([value, label]) => h("button", { class: "chip-button", type: "button", "aria-pressed": String(port === value), onclick: () => set(value) }, h("span", { text: `${value}, ${label}` }))));
    const same = port !== null && current().includes(port);
    const [tone, glyph, text] =
      box.value.trim() === ""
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
    verdict.className = `network-sshport-verdict ${tone}`;
    verdict.replaceChildren(icon(glyph, 14), h("span", { text }));
    const shownPort = port ?? fallback ?? "the new port";
    fill(
      plan,
      h("div", {}, h("h3", { text: "What the command does" }), stepList(commandSteps(reading, shownPort))),
      h("div", {}, h("h3", { text: "What you change yourself" }), h("ul", { class: "network-sshport-hand" }, changesByHand(reading, shownPort, reach).map(({ title, detail, chips = [], link }) => h("li", {}, h("strong", { text: title }), h("span", { text: detail }), chips.map((text) => copyChip(text)), link && h("a", { class: "link", href: link.href, text: link.label }))))),
    );
    go.querySelector("span")!.textContent = busy ? "Changing…" : port && !same ? `Change the port to ${port}` : "Change the port";
    go.disabled = busy || port === null || same || probe?.port !== port || probe.listening === true;
  }

  function paintOutcome() {
    if (run?.phase !== "done") return outcome.replaceChildren();
    const { id } = run;
    const moved = current().includes(run.to);
    const text = moved
      ? `SSH now listens on port ${run.to}${run.from ? `, where it listened on ${run.from}` : ""}. Other machines have to ask for the new port from now on.`
      : run.exitCode === 0
        ? `The command ended without an error, but the settings still name ${current().join(", ") || "another port"}. The Activity panel has what it said.`
        : "The port did not change. The Activity panel has what the command said and, when one of its checks failed, the command that puts it right.";
    outcome.replaceChildren(h("p", { class: `network-warp-outcome ${moved ? "good" : "bad"}` }, icon(moved ? "check" : "alert", 16), h("span", { text }), button({ label: "Show the run", small: true, tone: "ghost", onclick: () => activity.reveal(id) })));
  }

  const check = debounce(async () => {
    const mine = (ticket += 1);
    const port = typed();
    if (port === null || current().includes(port)) return;
    const answer = await request<Wire.PortProbe>("GET", `${TOOLS_API}/port?port=${port}`).catch(() => ({ port, listening: null }));
    if (mine !== ticket) return;
    probe = answer;
    paintForm();
  }, PROBE_MILLISECONDS);

  function changed(byHand: boolean) {
    touched ||= byHand;
    probe = null;
    ticket += 1;
    if (reading) paintForm();
    check();
  }

  function set(value: number) {
    box.value = String(value);
    changed(true);
  }

  async function submit() {
    const port = typed();
    if (!reading || starting || run?.phase === "running" || port === null) return;
    const from = current().join(", ");
    const agreed = await confirmAction({
      title: from ? `Move SSH from port ${from} to ${port}?` : `Move SSH to port ${port}?`,
      body: `This rewrites the SSH server's settings and restarts it. After that, machines reach this one on port ${port} only${from ? `, and connections to ${from} are refused` : ""}. Saved hosts and port forwards that name the old port stop working until you change them, and a router or cloud firewall that lets only the old port through will shut you out. ${reading.root ? "" : "The command asks for your password in a box on this page."}`.trim(),
      confirm: "Change the port", tone: "danger",
    });
    if (!agreed) return;
    starting = true;
    paintForm();
    try {
      // Interactive, so the password can be typed where sudo asks for it.
      const task = await activity.start({ title: `Move SSH to port ${port}`, emoji: "🔌", arguments: [...PATHS.changePort.split(" "), "--port", String(port)], interactive: true, reveal: true });
      run = { phase: "running", id: task.id, from, to: port };
      starting = false;
      paintForm();
      const ended = await task.done;
      run = { ...run, phase: "done", exitCode: ended.exit_code };
      onChanged();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    } finally {
      starting = false;
      if (reading) paintForm();
      paintOutcome();
    }
  }

  // The command's own default is offered as the port to move to, read from the command so it follows a change there.
  commandDetail(PATHS.changePort).then(({ parameters }) => {
    fallback = Number(parameters?.find((spec) => spec.name === "port")?.default) || null;
    if (fallback && !touched && !current().includes(fallback)) box.value = String(fallback);
    box.placeholder = String(fallback ?? "");
    changed(false);
  }, () => {});

  return {
    element,
    paint(answer: Wire.SshPort) {
      reading = answer;
      // The command's default is filled in as the port to move to, unless the server is on it already.
      if (!touched) box.value = fallback && !current().includes(fallback) ? String(fallback) : "";
      paintNow();
      paintForm();
      paintOutcome();
      if (probe?.port !== typed()) check();
    },
    fail(error: Error) {
      reading = null;
      state.replaceChildren();
      form.hidden = true;
      go.hidden = true;
      fill(now, reason(`The port could not be read: ${error.message}`), restartOffer());
    },
    setReach(next: {user: string; address: string}) {
      reach = next;
      if (reading) {
        paintNow();
        paintForm();
      }
    },
    adopt(preset: Preset) {
      if (portOf(String(preset?.port ?? "")) !== null) set(Number(preset.port));
    },
    focus() {
      element.scrollIntoView({ block: "start", behavior: "smooth" });
      if (!form.hidden) box.focus({ preventScroll: true });
    },
  };
}
