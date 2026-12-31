import type { ComponentType } from "react";
import type { AppContext, Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import type { PageProps } from "../../../Panel";
import { skeleton } from "../../../widgets";
import { failNotice } from "../kit";
import { route, useLoad } from "../../load";
import { hashOf, readShares, shareHead, type Share } from "./kit";
import { RunningList, useRunning } from "./running";
import { useShareTask } from "./task";

export type ShareContext = {
  overview: Wire.ShareOverview;
  context: AppContext;
  preset: Preset;
  reload: () => Promise<void>;
  running: ReturnType<typeof useRunning>;
  task: ReturnType<typeof useShareTask>;
};
type SharePage = {
  share: Share;
  lede: string;
  kinds: Wire.ShareKind[];
  runningTitle: string;
  Form: ComponentType<ShareContext>;
};

const WATCH_MILLISECONDS = 5000;
const EMPTY: Wire.RunningShare[] = [];

// One Share page: its head, how the last start went, what is running already, then the form. What runs comes first, since a share that is
// still open matters more than starting another.
export function sharePart({ share, lede, kinds, runningTitle, Form }: SharePage) {
  const page = route(hashOf(share));
  function Page({ context }: PageProps) {
    const preset = page.usePreset();
    const { data, loading, error, refresh, ref } = useLoad(readShares, kinds.length ? WATCH_MILLISECONDS : undefined);
    const running = useRunning(data?.running ?? EMPTY, refresh);
    const task = useShareTask(context.activity, refresh);
    const shown = data?.running.filter(item => kinds.includes(item.kind)) ?? EMPTY;
    return (
      <div className="network-part share-part" ref={ref}>
        {shareHead({ share, lede, activity: context.activity })}
        <div className="network-stack">
          {error && failNotice(error, refresh, "This machine's sharing programs could not be read")}
          {task.outcome}
          {shown.length > 0 && <RunningList title={runningTitle} running={running} shown={shown} />}
          {data ? <Form context={context} preset={preset} overview={data} reload={refresh} running={running} task={task} /> : loading && skeleton(1, "card")}
        </div>
      </div>
    );
  }
  return { Page, open: (_context: AppContext, { preset }: { preset: Preset }) => page.visit(preset) };
}
