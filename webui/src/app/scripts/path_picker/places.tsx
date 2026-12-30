import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon, icon, toast } from "../../../scripts/dom";
import { readPlaces, recentPaths } from "./api";

const PLACE_GLYPHS: Record<string, string> = {
  working: "terminal",
  home: "home",
  desktop: "monitor",
  documents: "report",
  downloads: "download",
  dropped: "layers",
  root: "server",
};
const SCORE_TITLE = "How often and how lately this folder was visited, as zoxide keeps count";
export const scoreMark = (score: number) => (
  <span className="pick-score" title={SCORE_TITLE}>
    {icon("bolt", 11)}
    <span>{Math.round(score).toLocaleString()}</span>
  </span>
);

type Navigation = { path: string; go: (path: string) => void };

export const Places = memo(function Places({ path, purpose, go }: Navigation & { purpose: string }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof readPlaces>>>();
  const [recent] = useState(() => recentPaths(purpose));
  useEffect(() => {
    let active = true;
    readPlaces().then(
      value => {
        if (active) setResult(value);
      },
      (error: Error) => {
        if (active) toast(error.message);
      },
    );
    return () => {
      active = false;
    };
  }, []);
  const place = (folder: string, label: string, glyph: string, score?: number) => (
    <button type="button" data-path={folder} key={folder + label} title={folder} aria-current={folder === path} onClick={() => go(folder)}>
      <Icon name={glyph} size={15} />
      <span>{label}</span>
      {score !== undefined && scoreMark(score)}
    </button>
  );
  const disk = (id: string) => id.startsWith("volume:") || id === "root";
  return (
    <aside className="pick-places">
      {result && (
        <>
          <h3>Places</h3>
          {result.places.filter(item => !disk(item.id)).map(item => place(item.path, item.label, PLACE_GLYPHS[item.id]))}
          <h3>Disks</h3>
          {result.places.filter(item => disk(item.id)).map(item => place(item.path, item.label, "server"))}
          {recent.length > 0 && (
            <>
              <h3>Recent</h3>
              {recent.map(item => place(item, item.split(/[\\/]/).filter(Boolean).at(-1) ?? item, "clock"))}
            </>
          )}
          {result.frequent.length > 0 && (
            <>
              <h3>Often visited</h3>
              {result.frequent.map(item => place(item.path, item.label, "bolt", item.score))}
            </>
          )}
        </>
      )}
    </aside>
  );
});

export const Crumbs = memo(function Crumbs({ path, go }: Navigation) {
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (nav.current) nav.current.scrollLeft = nav.current.scrollWidth;
  }, [path]);
  const windows = path.includes("\\");
  const parts = path.split(windows ? "\\" : "/").filter(Boolean);
  return (
    <nav ref={nav} className="pick-crumbs" aria-label="Folder">
      {!windows && path && (
        <button type="button" title="/" onClick={() => go("/")}>
          <Icon name="server" size={14} />
        </button>
      )}
      {parts.map((name, index) => {
        const folder = windows ? `${parts.slice(0, index + 1).join("\\")}${index === 0 ? "\\" : ""}` : `/${parts.slice(0, index + 1).join("/")}`;
        return (
          <Fragment key={folder}>
            <Icon name="chevron" size={12} />
            <button type="button" title={folder} onClick={() => go(folder)}>
              {name}
            </button>
          </Fragment>
        );
      })}
    </nav>
  );
});
