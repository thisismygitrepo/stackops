import { Fragment, useEffect, useRef } from "react";
import type { PageProps } from "../../Panel";
import { route, useLoad } from "../load";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { request } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { notice } from "../../widgets";
import "../../../styles/network_tools.css";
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

export function Page({ context: { activity } }: PageProps) {
  const preset = page.usePreset();
  const { ref, data, error, loading, refresh } = useLoad(read, WATCH_MILLISECONDS);
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // What runs is the first thing to know, so it leads while something runs. With nothing running, the form does.
  const list = (overview: Wire.ForwardsOverview) => <ForwardList key="list" forwards={overview.forwards} onStopped={refresh} />;
  const form = (overview: Wire.ForwardsOverview) =>
    overview.ssh_installed ? (
      <ForwardForm
        key="form"
        activity={activity}
        preset={preset}
        onStarted={({ wait }) => {
          clearTimeout(timer.current);
          if (wait) timer.current = window.setTimeout(refresh, SETTLE_MILLISECONDS);
          else refresh();
        }}
      />
    ) : (
      <Fragment key="form">
        {notice({
          glyph: "plug",
          title: "This machine has no ssh command",
          body: "Forwarding goes through SSH. Install the OpenSSH client and this page starts working.",
        })}
      </Fragment>
    );
  return (
    <div className={"network-part network-fwd" + (loading ? " loading" : "")} ref={ref}>
      {/* No refresh in the head: the list reads itself again every few seconds while the page is in view. */}
      {partHead({
        title: "Forward a port",
        lede: "Reach a port on another machine as if it were on this one. It travels inside SSH, so nothing new is opened to the network.",
        actions: [agentButton(activity, { title: "Forward a port", commands: [PATHS.mapPort] })],
      })}
      {error && failNotice(error, refresh, "The forwards could not be read")}
      {data && <div className="network-stack">{data.forwards.length > 0 ? [list(data), form(data)] : [form(data), list(data)]}</div>}
    </div>
  );
}
