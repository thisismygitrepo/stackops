import type { AppContext } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { h, toast } from "../../../../../scripts/dom";
import { request, state } from "../../../../../scripts/state";
import { agentButton } from "../../../agent_ask";
import { confirmAction, openSheet } from "../../../overlays";
import { button, emojiTile, skeleton } from "../../../widgets";
import { blurbOf, titleOf, trailOf } from "../../../words";
import { failNotice } from "../kit";
import { mergeTunnels } from "../tunnels/model";
import { ensure, reading, watch } from "../tunnels/reading";
import { PATHS, go } from "../words";
import { serviceBody } from "./service_parts";
import { DEFAULTS, TUNNELS_HASH, UPKEEP_API } from "./words";

// Reinstall the tunnel service is a sheet over the tunnels page, not a page: it is one decision about one machine, with nothing to
// search or sort, and the page behind it shows how the service stands once the run has ended. So opening it from anywhere goes there first.
export function open(context: AppContext) {
  if (location.hash === TUNNELS_HASH) return void show(context);
  // The app closes every sheet when the address changes, so this one opens after that.
  window.addEventListener("hashchange", () => show(context), { once: true });
  go(TUNNELS_HASH);
}

function show({ activity, tools }: AppContext) {
  const node = state.nodes.get(PATHS.reinstallService)!;
  const title = titleOf(node);
  const sheet = openSheet({ label: title, wide: true });
  const content = h("div", { class: "network-upkeep-service" }, skeleton(4, "row"));
  const start = button({ label: "Reinstall the service", glyph: "refresh", tone: "primary", onclick: reinstall });
  let standing: Wire.ServiceStanding | null = null;
  let problem: Error | null = null;
  start.disabled = true;

  function paint() {
    const { local } = reading;
    const failed = problem ?? reading.problem;
    if (failed && (standing === null || local === null)) return content.replaceChildren(failNotice(failed, load));
    if (standing === null || local === null) return;
    start.disabled = standing.blocker !== "";
    content.replaceChildren(...serviceBody({ standing, local, tunnel: mergeTunnels(local, reading.account).find((tunnel) => tunnel.asService) }));
  }

  // How the service stands is this view's own reading. What the tunnels page already read is taken from it, not asked for again.
  async function load() {
    problem = null;
    ensure();
    try {
      standing = await request<Wire.ServiceStanding>("GET", `${UPKEEP_API}/service`);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      problem = error;
    }
    paint();
  }

  async function reinstall() {
    if (!standing) return;
    const count = (standing.settings?.routes ?? []).filter((route) => route.hostname).length;
    const sure = await confirmAction({
      title: `Reinstall the tunnel service on ${state.boot.host || "this machine"}?`,
      body: `${standing.running ? `Its tunnel${count > 0 ? ` and the ${count} public address${count === 1 ? "" : "es"} it publishes go` : " goes"} down until the new service has started. ` : ""}The service's settings in ${DEFAULTS.settings} are replaced by a copy of ~/.cloudflared/config.yml. sudo asks for your password in a box on this page.`,
      confirm: "Reinstall it", tone: "danger",
    });
    if (!sure) return;
    // The sheet goes before the run starts: while it is open the Activity panel takes no keys, and sudo's question may be answered there instead of in the box.
    sheet.close();
    activity.start({ title, emoji: node.icon || "🔄", arguments: [...PATHS.reinstallService.split(" "), "--yes"], interactive: true, reveal: true }).catch((error) => toast(error.message));
  }

  sheet.body.append(
    h("header", { class: "tool-head" }, emojiTile(node.icon || "🔄", node.path, 56), h("div", {}, h("span", { class: "overline", text: trailOf(node) || "StackOps" }), h("h1", { text: title }), h("p", { text: blurbOf(node) }))),
    content,
  );
  sheet.foot.append(
    agentButton(activity, { title, commands: [PATHS.reinstallService], ideas: ["What would reinstalling change on this machine?"] }, { small: true }),
    button({ label: "All options", glyph: "sliders", title: "The command's own form", onclick: () => tools.open(PATHS.reinstallService, { plain: true }) }),
    h("span", { class: "spacer" }),
    button({ label: "Close", onclick: () => sheet.close() }),
    start,
  );
  sheet.foot.hidden = false;
  // The account's list can arrive after the sheet is up; it says whether another machine runs the same tunnel.
  sheet.closed.then(watch(paint));
  load();
}
