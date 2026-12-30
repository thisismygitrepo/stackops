import type { ComponentType } from "react";
import type { AppContext, Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import type { PageProps } from "../../../Panel";
import { skeleton } from "../../../widgets";
import { failNotice } from "../kit";
import { route, useLoad } from "../../load";
import { hashOf, readShares, shareHead, type Share } from "./kit";
import { RunningList, useRunning } from "./running";

export type ShareContext = {
  overview: Wire.ShareOverview;
  context: AppContext;
  preset: Preset;
  reload: () => Promise<void>;
  running: ReturnType<typeof useRunning>;
};
type SharePage = {
  share: Share;
  lede: string;
  kinds: Wire.ShareKind[];
  runningTitle: string;
  runningEmpty: string;
  Form: ComponentType<ShareContext>;
};

const WATCH_MILLISECONDS = 5000;
const EMPTY: Wire.RunningShare[] = [];

export function sharePart({ share, lede, kinds, runningTitle, runningEmpty, Form }: SharePage) {
  const page = route(hashOf(share));
  function Page({ context }: PageProps) {
    const preset = page.usePreset();
    const { data, loading, error, refresh, ref } = useLoad(readShares, kinds.length ? WATCH_MILLISECONDS : undefined);
    const running = useRunning(data?.running ?? EMPTY, refresh);
    return (
      <div className={"network-part share-part" + (loading ? " loading" : "")} ref={ref}>
        {shareHead({ share, lede, activity: context.activity, tools: context.tools, onRefresh: refresh })}
        {error && failNotice(error, refresh)}
        <div className="network-stack">
          {data ? (
            <>
              <Form context={context} preset={preset} overview={data} reload={refresh} running={running} />
              {!!kinds.length && (
                <RunningList
                  title={runningTitle}
                  empty={runningEmpty}
                  running={running}
                  shown={data.running.filter(item => kinds.includes(item.kind))}
                />
              )}
            </>
          ) : (
            loading && skeleton(2, "card")
          )}
        </div>
      </div>
    );
  }
  return { Page, open: (_context: AppContext, { preset }: { preset: Preset }) => page.visit(preset) };
}
