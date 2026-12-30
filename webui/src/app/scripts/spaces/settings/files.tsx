import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "../../../../scripts/dom";
import { Button, Search, Segments } from "../../controls";
import { openPopover } from "../../overlays";
import type { PartProps } from "../home";
import { Header, Path, Retry, focusCard, navigate } from "./controls";
import { FileCard } from "./files/card";
import { files, useReading, type FileOverview } from "./model";
import { FILES, FILES_HASH, FILE_ACTIONS, FILE_TOOLS, needsAttention, standingOf } from "./words";

const FILTERS = [
  ["all", "All"],
  ["here", "On this machine"],
  ["missing", "Not created"],
  ["attention", "Need attention"],
] as const;
const PLACE = {
  title: "Settings files",
  commands: ["devops config path", "devops config init", "devops config edit", "devops config validate", "devops config export-example"],
  about:
    "Every file StackOps reads its settings from, the person's own and this project's: where each is, whether it is there, and whether it passes its check.",
  ideas: ["Which of my settings files need attention, and why?"],
};
type Filter = (typeof FILTERS)[number][0];
const PASSES: Record<Filter, (standing: ReturnType<typeof standingOf>) => boolean> = {
  all: () => true,
  here: standing => !["missing", "unavailable"].includes(standing.id),
  missing: standing => standing.id === "missing",
  attention: needsAttention,
};

let arrival = { kind: "", action: "" };

export function open(which: string | undefined, action: keyof typeof FILE_ACTIONS) {
  const kind = which && Object.hasOwn(FILES, which) ? which : "";
  arrival = { kind, action: FILE_ACTIONS[action] };
  navigate(kind ? `${FILES_HASH}/${kind}` : FILES_HASH);
}

function Counts({ value }: { value: FileOverview }) {
  const standings = value.files.map(file => standingOf(file, value.checks.get(file.id)));
  const waiting = standings.filter(standing => standing.id === "checking").length;
  const attention = standings.filter(needsAttention).length;
  const tiles = [
    {
      glyph: "folder",
      hue: 252,
      label: "On this machine",
      count: standings.filter(PASSES.here).length,
      hint: `of ${standings.length} settings files`,
    },
    {
      glyph: "check",
      hue: 155,
      label: "Pass their check",
      count: standings.filter(standing => standing.id === "valid").length,
      hint: waiting ? `${waiting} still being checked` : "the check every command runs first",
    },
    { glyph: "alert", hue: 20, label: "Need attention", count: attention, hint: attention ? "see the cards marked in red" : "nothing to fix" },
  ];
  return (
    <div className="stats">
      {tiles.map((tile, i) => (
        <div key={tile.glyph} className="stat lit ready rise" style={{ "--i": i } as CSSProperties}>
          <span className="tile" style={{ "--hue": tile.hue, "--size": "38px" } as CSSProperties}>
            <Icon name={tile.glyph} size={17} />
          </span>
          <div className="stat-text">
            <span className="stat-label">{tile.label}</span>
            <strong>{tile.count}</strong>
            <span className="stat-hint">{tile.hint}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function Listing({ context, rest, value }: PartProps & { value: FileOverview }) {
  const [typed, setTyped] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const main = useRef<HTMLDivElement>(null);
  const term = typed.trim().toLowerCase();
  const rows = value.files.map(file => {
    const standing = standingOf(file, value.checks.get(file.id));
    const words = FILES[file.id];
    const hidden =
      !PASSES[filter](standing) || !`${words.title} ${words.about} ${file.kind} ${file.path} ${standing.label}`.toLowerCase().includes(term);
    return { file, standing, hidden };
  });
  const options = FILTERS.map(([id, label]) => [id, `${label} · ${rows.filter(({ standing }) => PASSES[id](standing)).length}`] as const);
  const reset = () => {
    setFilter("all");
    setTyped("");
  };
  const spot = rest[1];
  useLayoutEffect(() => {
    if (!spot || !Object.hasOwn(FILES, spot)) return;
    reset();
    const card = main.current?.querySelector<HTMLElement>(`[data-file="${spot}"]`);
    if (!card) return;
    const action = arrival.kind === spot ? arrival.action : "";
    arrival = { kind: "", action: "" };
    const frame = requestAnimationFrame(() => focusCard(card, action));
    return () => cancelAnimationFrame(frame);
  }, [spot, rest]);

  return (
    <div className="settings-files-body" ref={main}>
      <Counts value={value} />
      <div className="table-bar settings-files-bar">
        <Segments options={options} chosen={filter} onPick={setFilter} />
        <Search label="Search settings files" text={typed} change={setTyped} />
      </div>
      {rows.every(row => row.hidden) && (
        <div className="notice">
          <span className="notice-glyph">
            <Icon name="search" size={22} />
          </span>
          <h3>No settings file matches</h3>
          <p>Nothing fits this filter and search.</p>
          <Button small onClick={reset}>
            Show all {rows.length}
          </Button>
        </div>
      )}
      {(["home", "folder"] as const).map(scope => {
        const matching = rows.filter(({ file }) => file.scope === scope);
        return (
          <section key={scope} className="block" hidden={matching.every(row => row.hidden)}>
            <div className="section-head">
              <h2>{scope === "home" ? "Yours, on every project" : "This project's"}</h2>
              {scope === "folder" && (
                <span className="count">{value.project ? <Path path={value.project} /> : "the working folder is not part of one"}</span>
              )}
            </div>
            <div className="settings-files-grid">
              {matching.map(({ file, hidden }) => (
                <FileCard key={file.id} context={context} file={file} check={value.checks.get(file.id)} hidden={hidden} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export default function Files({ context, rest }: PartProps) {
  const { value, failure, loading } = useReading(files);
  function options(anchor: HTMLButtonElement) {
    const links = FILE_TOOLS.map(([path, title, blurb]) => (
      <button
        type="button"
        onClick={() => {
          popover.close();
          void context.tools.open(path, { plain: true });
        }}
      >
        <strong>{title}</strong>
        <span>{blurb}</span>
      </button>
    ));
    const popover = openPopover(
      anchor,
      <div className="settings-files-tools">
        <h3>The commands behind this page</h3>
        {links}
      </div>,
    );
  }

  return (
    <div className={`settings-files space-part swap${loading ? " loading" : ""}`}>
      <Header
        context={context}
        title="Settings files"
        place={PLACE}
        lede="Every file StackOps reads its settings from: where each is, whether it is there, and whether it passes its check."
        refresh={{ title: "Read the files again and check each one", reload: files.reload }}
      >
        <Button glyph="sliders" title="The commands behind this page as plain forms" onClick={({ currentTarget }) => options(currentTarget)}>
          All options
        </Button>
      </Header>
      {value ? (
        <Listing context={context} rest={rest} value={value} />
      ) : failure ? (
        <Retry title="The settings files could not be read" error={failure} retry={files.reload} />
      ) : (
        <div className="settings-files-grid">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="skeleton card" />
          ))}
        </div>
      )}
    </div>
  );
}
