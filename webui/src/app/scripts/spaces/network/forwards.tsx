import { useEffect, useRef } from "react";
import type { PageProps } from "../../Panel";
import { route, useLoad } from "../load";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { request } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { button, notice } from "../../widgets";
import { ForwardForm } from "./forwards/form";
import { ForwardList } from "./forwards/list";
import { failNotice, partHead } from "./kit";
import { API, HASHES, PATHS } from "./words";

const WATCH_MILLISECONDS = 5000;
const SETTLE_MILLISECONDS = 2500;
const page = route(HASHES.forwards);
const read = (signal: AbortSignal) => request<Wire.ForwardsOverview>("GET", `${API}/forwards`, undefined, signal);

export function open(_context: AppContext, { preset }: { preset: Preset }) {
  page.visit(preset);
}

export function Page({ context: { activity, tools } }: PageProps) {
  const preset = page.usePreset();
  const { ref, data, error, loading, refresh } = useLoad(read, WATCH_MILLISECONDS);
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className={"network-part network-fwd" + (loading ? " loading" : "")} ref={ref}>
      {partHead({
        title: "Forward a port",
        lede: "Reach a port on another machine as if it were on this one. The traffic travels inside SSH, so nothing new is opened to the network.",
        actions: [
          agentButton(activity, { commands: [PATHS.mapPort] }),
          button({ label: "Refresh", glyph: "refresh", onclick: refresh }),
          button({
            label: "All options",
            glyph: "sliders",
            title: "The command's own form, with every option it has",
            onclick: () => tools.open(PATHS.mapPort, { plain: true }),
          }),
        ],
      })}
      {error && failNotice(error, refresh)}
      {data && (
        <div className="network-stack">
          {data.ssh_installed ? (
            <ForwardForm
              activity={activity}
              preset={preset}
              onStarted={({ wait }) => {
                clearTimeout(timer.current);
                if (wait) timer.current = window.setTimeout(refresh, SETTLE_MILLISECONDS);
                else refresh();
              }}
            />
          ) : (
            notice({
              glyph: "plug",
              title: "This machine has no ssh command",
              body: "Forwarding goes through SSH. Install the OpenSSH client and this page starts working.",
            })
          )}
          <ForwardList forwards={data.forwards} onStopped={refresh} />
        </div>
      )}
    </div>
  );
}
