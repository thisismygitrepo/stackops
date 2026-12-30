import { Children, type CSSProperties } from "react";
import type * as W from "../../../../api/contracts";
import type { AppContext } from "../../context";
import { button, callout, copyChip, notice } from "../../widgets";
import { formatBytes } from "../../words";
import { stepTitle } from "./kit";
import { COLLECT_PATH, LEFT_OUT, SYNC_PATH, count } from "./words";

export type ExportStatus = { storage: { outside_dotfiles_root: string[] }; sync: W.SyncStatus };

const PART_HUES = [252, 200, 155, 30, 330, 290, 100];
// The statuses of a listed file whose newest version is on this machine only, so an archive made now would carry an older one or none.
const UNSAVED = ["Copy differs", "Contents differ", "Missing managed path"];

// The folder's parts, largest first, as one bar and a legend under it. Parts beyond the colours there are go into one last row.
function partsPicture(plan: W.DotfilesExportPlan) {
  const named = plan.parts.slice(0, PART_HUES.length - 1);
  const rest = plan.parts.slice(named.length);
  const rows = [
    ...named.map((part, index: number) => ({ ...part, label: part.name || "Loose files at the top", hue: PART_HUES[index] })),
    ...(rest.length > 0
      ? [
          {
            label: count(rest.length, "smaller folder", "smaller folders"),
            files: rest.reduce((total, part) => total + part.files, 0),
            size_bytes: rest.reduce((total, part) => total + part.size_bytes, 0),
            hue: PART_HUES.at(-1),
          },
        ]
      : []),
  ];
  const share = (row: W.Footprint) => (plan.size_bytes > 0 ? (row.size_bytes / plan.size_bytes) * 100 : 100 / rows.length);
  return [
    <div className="dotfiles-bar" role="img" aria-label="How the folder's size splits over its parts">
      {rows.map((row, index) => (
        <i
          key={index}
          style={{ "--hue": row.hue, flexGrow: Math.max(share(row), 0.6) } as CSSProperties}
          title={`${row.label}: ${formatBytes(row.size_bytes)}`}
        />
      ))}
    </div>,
    <ul className="dotfiles-parts">
      {rows.map((row, index) => (
        <li key={index}>
          <i className="dotfiles-dot" style={{ "--hue": row.hue } as CSSProperties} />
          <strong>{row.label}</strong>
          <span className="dim">{count(row.files, "file", "files")}</span>
          <span className="dotfiles-part-meter">
            <i style={{ "--hue": row.hue, width: Math.max(share(row), 1) + "%" } as CSSProperties} />
          </span>
          <span className="num">{formatBytes(row.size_bytes)}</span>
        </li>
      ))}
    </ul>,
  ];
}

// What the page has to say about the archive beyond its size: whether the list travels, what stays behind and why, and what on this machine
// is newer than its kept copy. `status` is the answer of the status command, or null while it is on its way or when it could not be read.
function remarks({ plan, status, tools }: { plan: W.DotfilesExportPlan; status: ExportStatus | null; tools: AppContext["tools"] }) {
  const outside = status?.storage?.outside_dotfiles_root?.length ?? 0;
  const unsaved = status?.sync?.user?.filter(entry => UNSAVED.includes(entry.status)).length ?? 0;
  return [
    plan.list_inside
      ? callout({ tone: "", title: "Your list of managed files goes with it", text: "The other machine learns from it where each file belongs." })
      : callout({
          tone: "warn",
          title: "There is no list of managed files in this folder",
          text: "The files travel, but the other machine will not know where each one belongs. Collect your settings first to make the list.",
        }),
    ...plan.left_out.map(item =>
      callout({
        tone: "warn",
        title: `${count(item.count, LEFT_OUT[item.reason].one, LEFT_OUT[item.reason].many)} left out`,
        text: LEFT_OUT[item.reason].why,
        extra: (
          <div className="dotfiles-examples">
            {Children.toArray(item.examples.map(path => copyChip(path)))}
            {item.count > item.examples.length && <span className="dim">{`and ${item.count - item.examples.length} more`}</span>}
          </div>
        ),
      }),
    ),
    outside > 0 &&
      callout({
        tone: "warn",
        title: `${count(outside, "managed file is", "managed files are")} kept outside this folder`,
        text: "The archive holds this folder only, so those stay behind. The Dotfiles page shows where each is kept.",
      }),
    unsaved > 0 &&
      callout({
        tone: "warn",
        title: `${count(unsaved, "file is", "files are")} newer on this machine than the kept copy`,
        text: "The archive is made from the kept copies. Save from this machine first if the newer versions should travel.",
        extra: button({
          label: "Save from this machine",
          glyph: "up",
          small: true,
          onclick: () => tools.open(SYNC_PATH, { preset: { direction: "up" } }),
        }),
      }),
  ];
}

export function contentsCard({ plan, status, tools }: { plan: W.DotfilesExportPlan; status: ExportStatus | null; tools: AppContext["tools"] }) {
  if (!plan.exists || plan.files === 0) {
    return (
      <section className="dotfiles-card">
        {notice({
          glyph: "folder",
          title: plan.exists ? "The dotfiles folder is empty" : "There is no dotfiles folder on this machine yet",
          body: "There is nothing to move. Collecting your settings fills the folder and writes the list of what is in it.",
          action: button({ label: "Collect my settings", glyph: "plus", small: true, onclick: () => tools.open(COLLECT_PATH) }),
        })}
      </section>
    );
  }
  return (
    <section className="dotfiles-card">
      {stepTitle(1, "What goes in")}
      <p className="dotfiles-total">
        <strong>{count(plan.files, "file", "files")}</strong>
        <span>{` · ${formatBytes(plan.size_bytes)} before packing · the whole folder, nothing picked out`}</span>
      </p>
      {Children.toArray(partsPicture(plan))}
      <div className="dotfiles-remarks">{Children.toArray(remarks({ plan, status, tools }))}</div>
    </section>
  );
}
