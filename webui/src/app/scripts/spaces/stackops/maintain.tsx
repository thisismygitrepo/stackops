import { Children, useEffect, useLayoutEffect, useRef, useState } from "react";
import { asError } from "../../../../scripts/state";
import type * as W from "../../../../api/contracts";
import type { PageProps } from "../../Panel";
import "../../../styles/stackops_maintain.css";
import { agentButton } from "../../agent_ask";
import { useStale } from "../../hooks";
import { replay } from "../../motion";
import { button, notice, pill, skeleton } from "../../widgets";
import { home } from "../machine/update/words";
import { partHead } from "./kit";
import { useArrival } from "./maintain/arrival";
import { Files } from "./maintain/files";
import { Images } from "./maintain/images";
import { Release } from "./maintain/release";
import { useRunner } from "./maintain/run";
import { Standing } from "./maintain/standing";
import { GET_SOURCE, PARTS, readFiles, readLatest, readRelease, readState } from "./maintain/words";
import { areaOf } from "./words";
import { orRestart } from "../../server_restart";

export type Bench = {
  state: W.BenchState | null;
  release: W.ReleasePlan | null;
  latest: Awaited<ReturnType<typeof readLatest>> | null;
  files: Awaited<ReturnType<typeof readFiles>> | null;
  failures: { state: string; files: string; release: string };
};
const empty: Bench = { state: null, release: null, latest: null, files: null, failures: { state: "", release: "", files: "" } };

const AREA = areaOf("maintain");
const ABOUT =
  "Where the StackOps source folder stands in git, the version it carries against the newest release on PyPI, and the maintainer's tools: the release, the files StackOps builds from its own code, and the Docker images. A release with its publish step commits and pushes, so never start one unasked.";
// What the view holds for a machine with no source folder: the same three parts, named and switched off.
const IDLE = [
  ["🚢", "Release", "Give StackOps its next version number, and publish it."],
  ["🧩", "Generated files", "Rebuild the command snapshot, the command chart, the skill's reference maps and the architecture graph."],
  ["🧱", "Docker images", "Build the images of StackOps and push them to a registry."],
];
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
  const { state, failures } = data;
  const part = rest.length === 0 && location.hash.endsWith("/build-assets") ? "files" : rest[0];
  const item = rest[1];
  const ready = !!state?.present && !!(data.files || failures.files);
  const refresh = () => load(false);
  useLayoutEffect(() => {
    if (!ready || !PARTS.includes(part)) return;
    const link = (name: string) => bench.current?.querySelector<HTMLElement>(`#stackops-maintain-${CSS.escape(name)}`);
    const target = (item && link(item)) || link(part);
    if (target) {
      target.scrollIntoView({ block: "start", behavior: "smooth" });
      replay(target, "stackops-maintain-flash");
    }
  }, [ready, part, item, arrival]);

  return (
    <div className={loading ? "stackops-maintain loading" : "stackops-maintain"}>
      {partHead({
        title: AREA.title,
        lede: "For whoever maintains StackOps. Where the source folder stands, the next release, the files built from StackOps's own code, and the Docker images.",
        actions: Children.toArray([
          agentButton(activity, {
            title: AREA.title,
            about: ABOUT,
            commands: AREA.commands,
            ideas: ["What does a release change, step by step?", "Why does a generated file show as changed?"],
          }),
          button({
            label: "Read again",
            glyph: "refresh",
            title: "Reads the folder again and asks PyPI and docker afresh",
            onclick: () => load(true),
          }),
        ]),
      })}
      {failures.state ? (
        notice({
          glyph: "alert",
          tone: "bad",
          title: "The source folder could not be read",
          body: failures.state,
          action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh })),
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
          <div className="stackops-maintain-idle">
            {IDLE.map(([emoji, title, text]) => (
              <div key={title} className="stackops-maintain-idle-card">
                <span className="stackops-maintain-idle-mark">{emoji}</span>
                <div>
                  <strong>{title}</strong>
                  <p>{text}</p>
                </div>
                {pill("Needs the source folder")}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="stackops-maintain-bench" ref={bench}>
          <Standing state={state} latest={data.latest} />
          <Release data={data} activity={activity} tools={tools} runner={runner} refresh={refresh} />
          <Files data={data} tools={tools} runner={runner} refresh={refresh} />
          <Images key={arrival?.index} state={state} tools={tools} runner={runner} preset={arrival?.preset ?? {}} />
        </div>
      )}
    </div>
  );
}
