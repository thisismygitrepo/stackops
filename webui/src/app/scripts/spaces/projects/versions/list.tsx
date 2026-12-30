import { useEffect, useEffectEvent, useRef, useState } from "react";
import type * as W from "../../../../../api/contracts";
import { toast } from "../../../../../scripts/dom";
import { asError } from "../../../../../scripts/state";
import type { AppContext, Preset } from "../../../context";
import { Search, Segments } from "../../../controls";
import { replay } from "../../../motion";
import { editFile } from "../../../space_kit";
import { button, notice } from "../../../widgets";
import { plural } from "../../../words";
import { countRepositories, shownPath } from "../words";
import { compareVersion, readDates } from "./api";
import { VersionCard, type Comparison, type Shown } from "./card";
import { openGoBack } from "./go_back";
import { KINDS, SORTS, matches, sorters } from "./words";

interface Props {
  context: AppContext;
  view: W.VersionsView;
  sort: string;
  onSort: (value: string) => void;
  refresh: () => void;
  initial: Preset;
}
interface Details extends Shown {
  comparison?: Comparison;
}
const closed: Details = { open: false, only: "" };

export function VersionList({ context, view, sort, onSort, refresh, initial }: Props) {
  const { workspace, versions } = view;
  const [term, setTerm] = useState("");
  const [kind, setKind] = useState("all");
  const [dates, setDates] = useState<Record<string, number | null>>({});
  const [details, setDetails] = useState(new Map<string, Details>());
  const list = useRef<HTMLDivElement>(null);
  const pending = useRef(new Map<string, AbortController>());
  const follow = useRef("");
  const opened = useRef(false);

  function update(name: string, change: Partial<Details>) {
    setDetails(previous => new Map(previous).set(name, { ...(previous.get(name) ?? closed), ...change }));
  }

  async function compare(name: string) {
    if (pending.current.has(name)) return;
    const controller = new AbortController();
    const { signal } = controller;
    pending.current.set(name, controller);
    update(name, { open: true, comparison: { phase: "loading" } });
    try {
      const data = await compareVersion(workspace, name, signal);
      if (!signal.aborted) update(name, { comparison: { phase: "done", data } });
    } catch (error) {
      if (!signal.aborted) update(name, { comparison: { phase: "failed", message: asError(error).message } });
    } finally {
      if (!signal.aborted) pending.current.delete(name);
    }
  }

  function goBack(version: W.VersionView) {
    void openGoBack({
      context,
      version,
      directory: workspace,
      onDone: () => {
        if (!list.current) return;
        follow.current = version.version;
        refresh();
      },
    });
  }

  const reloadDetails = useEffectEvent(() => {
    const redo = new Set<string>();
    for (const [name, shown] of details) if (shown.comparison && shown.open) redo.add(name);
    if (follow.current) redo.add(follow.current);
    follow.current = "";
    if (!opened.current) {
      opened.current = true;
      if (initial.version && (initial.intent === "status" || initial.intent === "checkout")) {
        const version = versions.find(item => item.version === initial.version);
        if (!version) toast(`No version named “${initial.version}” is saved in ${shownPath(workspace)}.`);
        else {
          if (initial.intent === "status") redo.add(version.version);
          else if (!version.dirty) goBack(version);
          const card = list.current?.querySelector<HTMLElement>(`[data-version="${CSS.escape(version.version)}"]`);
          if (card) {
            card.scrollIntoView({ block: "center", behavior: "smooth" });
            replay(card, "projects-versions-flash");
          }
        }
      }
    }
    setDetails(previous => new Map([...previous].map(([name, shown]) => [name, { ...shown, comparison: undefined }])));
    for (const version of versions) if (redo.has(version.version)) void compare(version.version);
  });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    reloadDetails();
    if (versions.length)
      void readDates(workspace, signal).then(
        answer => {
          if (!signal.aborted) setDates(answer.dates);
        },
        () => {},
      );
    const tasks = pending.current;
    return () => {
      controller.abort();
      for (const task of tasks.values()) task.abort();
      tasks.clear();
    };
  }, [workspace, versions]);

  if (!view.exists)
    return notice({
      glyph: "folder",
      title: "No folder there",
      body: `Nothing is at ${shownPath(workspace)}. Pick the folder your repositories sit in.`,
    });
  if (view.problem)
    return notice({
      glyph: "alert",
      tone: "bad",
      title: "The versions file here cannot be read",
      body: view.problem,
      action: button({
        label: "Open the file",
        glyph: "terminal",
        small: true,
        onclick: () => editFile(context.activity, { title: "versions.json", kind: "file", path: view.file }),
      }),
    });
  if (!versions.length)
    return notice({
      glyph: "layers",
      title: "No version saved here yet",
      body: view.repositories_now
        ? `Save one above to record where the ${countRepositories(view.repositories_now)} in this folder stand. After that you can see what moved, and go back.`
        : "This folder holds no repository right inside it. Pick the folder your repositories sit in, or one repository.",
    });

  const terms = term.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = versions
    .filter(item => (kind === "all" || (kind === "record") === item.dirty > 0) && (!terms.length || matches(item, terms)))
    .sort(sorters[sort]);
  const restorable = versions.filter(item => !item.dirty).length;
  const counts = [versions.length, restorable, versions.length - restorable];

  return (
    <>
      <div className="table-bar projects-versions-bar">
        <Search label="Search names, notes and repositories" text={term} change={setTerm} />
        <Segments options={KINDS.map(([id, label], i) => [id, `${label} ${counts[i]}`] as const)} chosen={kind} onPick={setKind} />
        <span className="spacer" />
        <span className="dim">Sort</span>
        <Segments options={SORTS} chosen={sort} onPick={onSort} />
        <span className="count">
          {rows.length !== versions.length && `${rows.length} of `}
          {plural(versions.length, "version")}
        </span>
      </div>
      <div className="projects-versions-list" ref={list}>
        {!rows.length &&
          notice({
            glyph: "search",
            title: "Nothing matches",
            body: "No saved version fits what is typed and the filter that is on.",
            action: button({
              label: "Show everything",
              small: true,
              onclick: () => {
                setTerm("");
                setKind("all");
              },
            }),
          })}
        {rows.map(version => {
          const name = version.version;
          const shown = details.get(name) ?? closed;
          return (
            <VersionCard
              key={name}
              version={version}
              date={dates[name] ?? null}
              comparison={shown.comparison}
              shown={shown}
              term={terms[0] ?? ""}
              onCompare={() => compare(name)}
              onGoBack={() => goBack(version)}
              onChange={change => update(name, change)}
            />
          );
        })}
      </div>
    </>
  );
}
