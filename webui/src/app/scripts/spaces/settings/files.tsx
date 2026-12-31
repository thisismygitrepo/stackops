import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../../../../scripts/dom";
import { Button, Search, Segments } from "../../controls";
import type { PartProps } from "../home";
import { Header, Path, Retry, focusCard, navigate } from "./controls";
import { FileCard } from "./files/card";
import { files, useReading, type FileOverview } from "./model";
import { FILES, FILES_HASH, FILE_ACTIONS, needsAttention, standingOf } from "./words";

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
  // A filter that would show nothing is left out, apart from the one in use.
  const options = FILTERS.map(([id, label]) => [id, label, rows.filter(({ standing }) => PASSES[id](standing)).length] as const)
    .filter(([id, , count]) => id === "all" || id === filter || count > 0)
    .map(([id, label, count]) => [id, `${label} · ${count}`] as const);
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
      <div className="table-bar">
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
        // The files that are there come first, so the ones still to create do not sit between them.
        const matching = rows.filter(({ file }) => file.scope === scope).sort((left, right) => Number(right.file.exists) - Number(left.file.exists));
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
  return (
    <div className={`settings-files space-part swap${loading ? " loading" : ""}`}>
      <Header
        context={context}
        title="Settings files"
        place={PLACE}
        lede="Every file StackOps reads its settings from, and whether each one passes its check."
        refresh={files.reload}
      />
      {value ? (
        <Listing context={context} rest={rest} value={value} />
      ) : failure ? (
        <Retry title="The settings files could not be read" error={failure} retry={files.reload} />
      ) : (
        <div className="settings-files-grid">
          {[0, 1, 2, 3, 4, 5].map(i => (
            <div key={i} className="skeleton card" />
          ))}
        </div>
      )}
    </div>
  );
}
