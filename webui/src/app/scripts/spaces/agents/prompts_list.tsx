import { tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { button, notice, pill } from "../../widgets";
import { markAll, snippetAround } from "./loose_text";
import { canChange, sourceLabel } from "./prompts_files";
import { promptFace, titleOfPrompt } from "./prompts_reader";
import type { PromptCatalogEntry, PromptCatalog, PromptCatalogSource } from "../../../../api/contracts";

export const EVERYTHING = "all";
export const keyOf = (prompt: PromptCatalogEntry) => `${prompt.source}\n${prompt.name}`;
export const groupOf = (prompt: PromptCatalogEntry) => prompt.group ?? "";

// One line of the list. When the search word is only found inside the prompt's text, the line shows where.
export function promptRow(
  prompt: PromptCatalogEntry,
  { term, chosen, onPick }: { term: string; chosen: boolean; onPick: (picked: PromptCatalogEntry) => void },
) {
  const title = titleOfPrompt(prompt.name);
  const named = !term || `${title} ${prompt.description ?? ""}`.toLowerCase().includes(term);
  const blurb = (named ? null : snippetAround(prompt.text, term)) ?? prompt.description ?? prompt.text.trim().split("\n")[0];
  return (
    <button
      key={keyOf(prompt)}
      className="prompt-row"
      type="button"
      role="option"
      data-key={keyOf(prompt)}
      aria-selected={chosen}
      tabIndex={chosen ? 0 : -1}
      onClick={() => onPick(prompt)}
    >
      {promptFace(prompt, 38)}
      <span className="prompt-row-text">
        <strong>{markAll(title, term)}</strong>
        <span className="prompt-row-blurb">{markAll(blurb, term)}</span>
        <span className="prompt-row-meta">
          {prompt.group && pill(prompt.group)}
          <span className="dim">{sourceLabel(prompt.source)}</span>
        </span>
      </span>
    </button>
  );
}

// Group chips for the prompts of the place being looked at, biggest group first. Empty when there is nothing to choose between.
export function groupChips(prompts: PromptCatalogEntry[], group: string, onPick: (value: string) => void) {
  const counts = new Map<string, number>();
  for (const prompt of prompts) counts.set(groupOf(prompt), (counts.get(groupOf(prompt)) ?? 0) + 1);
  if (counts.size < 2) return [];
  const options: [string, string, number][] = [
    [EVERYTHING, "Every group", prompts.length],
    ...[...counts].sort((left, right) => right[1] - left[1]).map(([value, count]): [string, string, number] => [value, value || "No group", count]),
  ];
  return options.map(([value, label, count]) => (
    <button
      key={value}
      className="chip-button"
      type="button"
      aria-pressed={value === group}
      onClick={() => onPick(value === group ? EVERYTHING : value)}
    >
      <span>{label}</span>
      <b>{String(count)}</b>
    </button>
  ));
}

export function emptyNotice({
  catalog,
  source,
  term,
  onCreate,
  onShowAll,
}: {
  catalog: PromptCatalog;
  source: string;
  term: string;
  onCreate: (source: PromptCatalogSource) => void;
  onShowAll: () => void;
}) {
  const record = catalog.sources.find(candidate => candidate.source === (source === EVERYTHING ? "user" : source));
  const bare = source === EVERYTHING ? catalog.prompts.length === 0 : record?.prompt_count === 0;
  if (!bare || term || !record) {
    return notice({
      glyph: "search",
      title: "No prompt matches",
      body: "Try a different word, or look in every place and group.",
      action: button({ label: "Show everything", small: true, onclick: onShowAll }),
    });
  }
  const creatable = !record.exists && canChange(record);
  return notice({
    glyph: "sparkle",
    title: record.source === "user" ? "You have no prompts of your own yet" : `Nothing is saved under “${sourceLabel(record.source)}” yet`,
    body: creatable
      ? "A prompt is a set of instructions you write once and hand to an agent whenever you need it. Create the file and it starts with an example for you to rewrite."
      : `Add a prompt to ${tildify(record.path, state.boot.home)} and it shows up here.`,
    action: creatable && button({ label: "Create a prompts file", glyph: "plus", tone: "primary", onclick: () => onCreate(record) }),
  });
}
