import type * as Wire from "../../../../api/contracts";
import type { Activity } from "../../activity";
import { toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { openPopover } from "../../overlays";
import { editButton } from "../../space_kit";
import { button, pathChip, pill } from "../../widgets";
import { humanize, plural } from "../../words";
type PromptLocation = Pick<Wire.PromptCatalogSource, "source" | "path">;

const SOURCE_LABELS: Record<string, string> = { workspace: "This project", user: "Yours", library: "Built in", "custom-file": "Chosen file" };
const BLURBS: Record<string, string> = {
  workspace: "Shared with everyone who works in this project.",
  user: "Your own, on hand in every project.",
  library: "Comes with StackOps and is updated with it.",
};

const kindOf = (record: PromptLocation) => record.source.split(":")[0];
export function sourceLabel(source: string) {
  const [kind, member] = source.split(":");
  const label = SOURCE_LABELS[kind] ?? humanize(kind);
  return member ? `${label} · ${member}` : label;
}
export const canChange = (record: PromptLocation) => kindOf(record) !== "library";
// What the shared Edit control needs to open the file behind a place, or behind one prompt: both carry `source` and `path`.
export const editTarget = (record: PromptLocation) => ({ title: `prompts · ${sourceLabel(record.source)}`, kind: "prompts", path: record.path });

// Makes the file with one example prompt in it. Runs out of sight and only opens the activity panel if it goes wrong.
export async function createPromptFile(activity: Activity, record: Wire.PromptCatalogSource) {
  const run = await activity.start({
    title: "Create a prompts file",
    emoji: "📄",
    arguments: ["agents", "config", "init", "prompts", "--custom-path", record.path],
    interactive: false,
    reveal: false,
  });
  const outcome = await run.done;
  if (outcome.exit_code !== 0) {
    activity.reveal(run.id);
    return false;
  }
  activity.remove(run.id);
  toast("Created the file with one example prompt for you to rewrite.", "info");
  return true;
}

export function openPromptFiles(
  anchor: HTMLElement,
  { activity, sources, onCreate }: { activity: Activity; sources: Wire.PromptCatalogSource[]; onCreate: (source: Wire.PromptCatalogSource) => void },
) {
  const edit = (record: Wire.PromptCatalogSource) => {
    const control = editButton(activity, editTarget(record), { small: true });
    return <span onClick={() => popover.close()}>{control}</span>;
  };
  const create = (record: Wire.PromptCatalogSource) => () => {
    popover.close();
    onCreate(record);
  };
  const popover = openPopover(
    anchor,
    <div className="prompt-files">
      <h3>Where prompts are kept</h3>
      <p className="dim">Every prompt is a named piece of text in one of these files. Add one to a file and it shows up here.</p>
      {sources.map(record => (
        <div className="prompt-file">
          <div className="prompt-file-head">
            <strong>{sourceLabel(record.source)}</strong>
            {record.exists ? pill(plural(record.prompt_count, "prompt"), record.prompt_count ? "accent" : "") : pill("Not created yet", "warn")}
          </div>
          <p className="dim">{BLURBS[kindOf(record)] ?? ""}</p>
          {pathChip(record.path)}
          {canChange(record) && (
            <div className="prompt-file-actions">
              {agentButton(
                activity,
                filePlace(editTarget(record), { ideas: [record.exists ? "Save a prompt that …" : "Create this file with a prompt that …"] }),
                { small: true },
              )}
              {record.exists
                ? edit(record)
                : button({ label: "Create this file", glyph: "plus", small: true, tone: "primary", onclick: create(record) })}
            </div>
          )}
        </div>
      ))}
    </div>,
  );
  return popover;
}
