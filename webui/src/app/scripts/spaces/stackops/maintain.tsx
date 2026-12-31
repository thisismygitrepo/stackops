import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { asError } from "../../../../scripts/state";
import type * as W from "../../../../api/contracts";
import type { PageProps } from "../../Panel";
import "../../../styles/stackops_maintain.css";
import { Segments } from "../../controls";
import { useStale } from "../../hooks";
import { replay } from "../../motion";
import { refreshButton } from "../../space_kit";
import { notice, skeleton } from "../../widgets";
import { home } from "../machine/update/words";
import { partHead, readFailure, useAsk } from "./kit";
import { useArrival } from "./maintain/arrival";
import { Files } from "./maintain/files";
import { Images } from "./maintain/images";
import { Release } from "./maintain/release";
import { runStrip, useRunner } from "./maintain/run";
import { Standing } from "./maintain/standing";
import { GET_SOURCE, PARTS, partAddress, readFiles, readLatest, readRelease, readState } from "./maintain/words";
import { areaOf, go } from "./words";

export type Bench = {
  state: W.BenchState | null;
  release: W.ReleasePlan | null;
  latest: Awaited<ReturnType<typeof readLatest>> | null;
  files: Awaited<ReturnType<typeof readFiles>> | null;
  failures: { state: string; files: string; release: string };
};
const empty: Bench = { state: null, release: null, latest: null, files: null, failures: { state: "", release: "", files: "" } };

const AREA = areaOf("maintain");
function useBench() {
  const [data, setData] = useState(empty);
  const [loading, setLoading] = useState(true);
  const request = useRef<AbortController>(null);
  const active = useRef(false);

  async function load(fresh: boolean) {
    if (!active.current) return empty;
    request.current?.abort();
    const { signal } = (request.current = new AbortController());
    setLoading(true);
    let state;
    try {
      state = await readState(signal);
    } catch (cause) {
      if (signal.aborted) return empty;
      const failed = { ...empty, failures: { ...empty.failures, state: asError(cause).message } };
      setData(failed);
      setLoading(false);
      return failed;
    }
    if (signal.aborted) return empty;
    if (!state.present) {
      const absent = { ...empty, state };
      setData(absent);
      setLoading(false);
      return absent;
    }
    setData(previous => ({ ...previous, state, failures: { ...previous.failures, state: "" } }));
    const result: Bench = { ...empty, state, failures: { ...empty.failures } };
    void readLatest(fresh, signal)
      .catch(() => ({ trouble: "offline" as const, version: "", released_at: "", standing: "unknown" as const }))
      .then(latest => {
        if (!signal.aborted) setData(previous => ({ ...previous, latest }));
      });
    async function part<K extends "release" | "files">(name: K, promise: Promise<Bench[K]>) {
      try {
        result[name] = await promise;
      } catch (cause) {
        result.failures[name] = asError(cause).message;
      }
      if (!signal.aborted)
        setData(previous => ({ ...previous, [name]: result[name], failures: { ...previous.failures, [name]: result.failures[name] } }));
    }
    await Promise.all([part("release", readRelease(signal)), part("files", readFiles(signal))]);
    if (signal.aborted) return empty;
    setLoading(false);
    return result;
  }
  useEffect(() => {
    active.current = true;
    void load(false);
    return () => {
      active.current = false;
      request.current?.abort();
    };
  }, []);
  useStale(() => {
    void load(false);
  });
  return { data, loading, load };
}

export function Page({ context: { activity, tools }, rest }: PageProps) {
  const arrival = useArrival();
  const { data, loading, load } = useBench();
  const runner = useRunner(activity);
  const bench = useRef<HTMLDivElement>(null);
  const ask = useAsk(activity, "maintain");
  const { state, failures } = data;
  const wanted = rest.length === 0 && location.hash.endsWith("/build-assets") ? "files" : rest[0];
  const part = PARTS.find(([id]) => id === wanted)?.[0] ?? PARTS[0][0];
  const item = rest[1];
  const ready = !!state?.present && !!(data.files || failures.files);
  const refresh = () => load(false);
  // One of the generated files named in the address is brought into view and marked for a moment.
  useLayoutEffect(() => {
    if (!ready || part !== "files" || !item) return;
    const target = bench.current?.querySelector<HTMLElement>(`#stackops-maintain-${CSS.escape(item)}`);
    if (target) {
      target.scrollIntoView({ block: "nearest", behavior: "smooth" });
      replay(target, "stackops-maintain-flash");
    }
  }, [ready, part, item, arrival]);

  return (
    <div className={loading ? "stackops-maintain loading" : "stackops-maintain"}>
      {partHead({
        title: AREA.title,
        lede: "For whoever maintains StackOps: cut a release, rebuild the files built from its own code, and build the Docker images.",
        actions: [ask, refreshButton(() => void load(true))],
      })}
      {failures.state ? (
        readFailure({
          title: "The source folder could not be read",
          body: "The server did not say where the StackOps source folder stands. A web UI started before this view existed needs a restart.",
          raw: failures.state,
          retry: refresh,
        })
      ) : !state ? (
        <div className="stackops-maintain-waiting">
          {skeleton(1, "card")}
          {skeleton(3, "row")}
        </div>
      ) : !state.present ? (
        <div className="stackops-maintain-absent">
          {notice({
            glyph: "folder",
            title: "This needs the StackOps source folder",
            body: `StackOps runs here from an installed package. A release, the generated files and the images are all made from its source folder, and there is none at ${home(state.folder)}.`,
            action: (
              <a className="btn primary" href={GET_SOURCE}>
                <span>Get the source folder</span>
              </a>
            ),
          })}
        </div>
      ) : (
        <div className="stackops-maintain-bench" ref={bench}>
          <div className="table-bar stackops-maintain-tabs">
            <Segments options={PARTS} chosen={part} onPick={id => go(partAddress(id))} />
          </div>
          {runStrip(runner)}
          {part === "release" && (
            <>
              <Standing state={state} latest={data.latest} />
              <Release data={data} activity={activity} runner={runner} refresh={refresh} />
            </>
          )}
          {part === "files" && <Files data={data} runner={runner} refresh={refresh} />}
          {part === "images" && <Images key={arrival?.index} state={state} tools={tools} runner={runner} preset={arrival?.preset ?? {}} />}
        </div>
      )}
    </div>
  );
}
