import type { PageProps } from "../../Panel";
import { Segments } from "../../controls";
import { useLoad } from "../load";
import type { AppContext } from "../../context";
import type { OfflineState } from "../../../../api/contracts";
import "../../../styles/stackops_offline.css";
import { skeleton } from "../../widgets";
import { partHead, readFailure, useAsk } from "./kit";
import { useBuild } from "./offline/build";
import { useDownload } from "./offline/download";
import { Shelf } from "./offline/shelf";
import { JOBS, type OfflineJob, readState, jobs } from "./offline/words";
import { addressOf, areaOf, go } from "./words";

const AREA = areaOf("offline");

function Jobs({ context, shown, state }: { context: AppContext; shown: OfflineJob; state: OfflineState }) {
  const build = useBuild({ ...context, state, active: shown === "build", preset: jobs.build.usePreset() });
  const download = useDownload({
    ...context,
    state,
    active: shown === "download",
    preset: jobs.download.usePreset(),
    onBuild: () => go(addressOf("offline", "build")),
  });
  const active = shown === "build" ? build : download;
  return (
    <>
      <div className="stackops-offline-body">{active.body}</div>
      <Shelf found={active.found} />
    </>
  );
}

export function Page({ context, rest }: PageProps) {
  const { data, error, refresh } = useLoad(readState);
  const shown = JOBS.find(([id]) => id === rest[0])?.[0] ?? JOBS[0][0];
  const ask = useAsk(context.activity, "offline");
  return (
    <div className="stackops-offline">
      {partHead({
        title: AREA.title,
        lede: "Get StackOps onto a machine that has no internet. Download an installer that is already published, or build one from this machine.",
        actions: [ask],
      })}
      <div className="table-bar stackops-offline-bar-row">
        <Segments options={JOBS} chosen={shown} onPick={id => go(addressOf("offline", id))} />
      </div>
      {data ? (
        <Jobs context={context} state={data} shown={shown} />
      ) : (
        <div className="stackops-offline-body">
          {error ? (
            readFailure({
              title: "This machine could not be read",
              body: "The server did not say what an installer would be made of here, or where it would go.",
              raw: error.message,
              retry: refresh,
            })
          ) : (
            <>
              {skeleton(1, "card")}
              {skeleton(2, "row")}
            </>
          )}
        </div>
      )}
    </div>
  );
}
