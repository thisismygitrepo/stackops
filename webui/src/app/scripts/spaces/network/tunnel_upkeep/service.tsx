import { go, useLoad } from "../../load";
import type { AppContext } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { toast } from "../../../../../scripts/dom";
import { request, state } from "../../../../../scripts/state";
import { agentButton } from "../../../agent_ask";
import { confirmAction, showSheet } from "../../../overlays";
import { button, emojiTile, skeleton } from "../../../widgets";
import { blurbOf, titleOf, trailOf } from "../../../words";
import { failNotice } from "../kit";
import { mergeTunnels } from "../tunnels/model";
import { refresh, useTunnels } from "../tunnels/reading";
import { PATHS } from "../words";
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

const read = (signal: AbortSignal) => request<Wire.ServiceStanding>("GET", `${UPKEEP_API}/service`, undefined, signal);

function show(context: AppContext) {
  const node = state.nodes.get(PATHS.reinstallService)!;
  return showSheet({ label: titleOf(node), wide: true }, close => <Service {...context} close={close} />);
}

function Service({ activity, tools, close }: AppContext & { close: () => void }) {
  const node = state.nodes.get(PATHS.reinstallService)!;
  const title = titleOf(node);
  const reading = useTunnels();
  const { data: standing, error, refresh: reload } = useLoad(read);
  const failed = error ?? reading.problem;
  const { local } = reading;

  async function reinstall() {
    if (!standing) return;
    const count = (standing.settings?.routes ?? []).filter(route => route.hostname).length;
    const sure = await confirmAction({
      title: `Reinstall the tunnel service on ${state.boot.host || "this machine"}?`,
      body: `${standing.running ? `Its tunnel${count > 0 ? ` and the ${count} public address${count === 1 ? "" : "es"} it publishes go` : " goes"} down until the new service has started. ` : ""}The service's settings in ${DEFAULTS.settings} are replaced by a copy of ~/.cloudflared/config.yml. sudo asks for your password in a box on this page.`,
      confirm: "Reinstall it",
      tone: "danger",
    });
    if (!sure) return;
    // The sheet goes before the run starts: while it is open the Activity panel takes no keys, and sudo's question may be answered there instead of in the box.
    close();
    activity
      .start({ title, emoji: node.icon || "🔄", arguments: [...PATHS.reinstallService.split(" "), "--yes"], interactive: true, reveal: true })
      .catch(error => toast(error.message));
  }

  return (
    <>
      <div className="sheet-body">
        <header className="tool-head">
          {emojiTile(node.icon || "🔄", node.path, 56)}
          <div>
            <span className="overline">{trailOf(node) || "StackOps"}</span>
            <h1>{title}</h1>
            <p>{blurbOf(node)}</p>
          </div>
        </header>
        <div className="network-upkeep-service">
          {failed
            ? failNotice(failed, () => {
                reload();
                refresh();
              })
            : standing && local
              ? serviceBody({ standing, local, tunnel: mergeTunnels(local, reading.account).find(tunnel => tunnel.asService) })
              : skeleton(4, "row")}
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(
          activity,
          { title, commands: [PATHS.reinstallService], ideas: ["What would reinstalling change on this machine?"] },
          { small: true },
        )}
        {button({
          label: "All options",
          glyph: "sliders",
          title: "The command's own form",
          onclick: () => tools.open(PATHS.reinstallService, { plain: true }),
        })}
        <span className="spacer" />
        {button({ label: "Close", onclick: () => close() })}
        {button({
          label: "Reinstall the service",
          glyph: "refresh",
          tone: "primary",
          onclick: reinstall,
          disabled: !standing || !local || !!standing.blocker || !!failed,
        })}
      </div>
    </>
  );
}
