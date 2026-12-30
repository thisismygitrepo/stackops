import { useState, useMemo, useRef, useLayoutEffect } from "react";
import type { PageProps } from "../../Panel";
import { Search, Segments } from "../../controls";
import { asError } from "../../../../scripts/state";
import type * as Wire from "../../../../api/contracts";
import { toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { markStale } from "../../data";
import { useLivePanel } from "../../live_panel";
import { editFile } from "../../space_kit";
import { button } from "../../widgets";
import { plural } from "../../words";
import { canChange, createPromptFile, editTarget, openPromptFiles, sourceLabel } from "./prompts_files";
import { EVERYTHING, emptyNotice, groupChips, groupOf, keyOf, promptRow } from "./prompts_list";
import { PromptReader, titleOfPrompt } from "./prompts_reader";

const ADDRESS = "#/agents/prompts";
const STEP_KEYS: Record<string, number | undefined> = { ArrowDown: 1, ArrowUp: -1, Enter: 0 };

// Browse and read the saved prompts: a filterable list on one side, the chosen prompt in full on the other. The address is #/agents/prompts/<name>[/<place>].

export function Page({ context: { activity, tools }, rest }: PageProps) {
  const [catalog, setCatalog] = useState<Wire.PromptCatalog>();
  const [filter, search] = useState("");
  const term = filter.trim().toLowerCase();
  const [place, setSource] = useState<string>(EVERYTHING);
  const [chosen, setGroup] = useState<string>(EVERYTHING);
  const [selected, setSelected] = useState<string>();
  const [reader, read] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const prompts = useMemo(
    () =>
      catalog?.prompts.map(prompt => ({
        ...prompt,
        haystack:
          `${prompt.name} ${titleOfPrompt(prompt.name)} ${prompt.group ?? ""} ${prompt.description ?? ""} ${sourceLabel(prompt.source)} ${prompt.text}`.toLowerCase(),
      })) ?? [],
    [catalog],
  );
  const source = catalog?.sources.some(record => record.source === place) ? place : EVERYTHING;
  const within = useMemo(() => prompts.filter(prompt => source === EVERYTHING || prompt.source === source), [prompts, source]);
  const group = within.some(prompt => groupOf(prompt) === chosen) ? chosen : EVERYTHING;
  const shown = within.filter(prompt => (group === EVERYTHING || groupOf(prompt) === group) && (!term || prompt.haystack.includes(term)));
  const current = shown.find(prompt => keyOf(prompt) === selected) ?? shown[0];
  const address = useRef<string[]>(undefined);
  const focus = useRef(false);
  function showAll() {
    search("");
    setSource(EVERYTHING);
    setGroup(EVERYTHING);
  }
  function select(prompt: Wire.PromptCatalogEntry, deliberate: boolean) {
    setSelected(keyOf(prompt));
    if (deliberate) read(true);
    if (!deliberate && !location.hash.startsWith(ADDRESS + "/")) return;
    const twin = prompts.some(other => other.name === prompt.name && other.source !== prompt.source);
    history.replaceState(null, "", ADDRESS + "/" + encodeURIComponent(prompt.name) + (twin ? "/" + encodeURIComponent(prompt.source) : ""));
  }
  useLayoutEffect(() => {
    if (!catalog || address.current === rest) return;
    address.current = rest;
    const [name, place] = rest;
    if (!name) {
      read(false);
      return;
    }
    const prompt = prompts.find(candidate => candidate.name === name && (!place || candidate.source === place));
    if (!prompt) {
      toast("There is no saved prompt called “" + name + "”.");
      return;
    }
    if (!shown.includes(prompt)) showAll();
    select(prompt, true);
  }, [catalog, rest, prompts]);
  useLayoutEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!row) return;
    if (focus.current) {
      row.focus({ preventScroll: true });
      focus.current = false;
    }
    if (list.current?.offsetParent) row.scrollIntoView({ block: "nearest" });
    else if (reader) list.current?.parentElement?.scrollIntoView({ block: "nearest" });
  }, [current, reader]);
  function step(event: React.KeyboardEvent) {
    const move = STEP_KEYS[event.key];
    if (move === undefined || (!move && event.currentTarget === list.current)) return;
    const next = shown[Math.max(0, Math.min(shown.length - 1, shown.indexOf(current) + move))];
    if (!next) return;
    event.preventDefault();
    focus.current = event.currentTarget === list.current;
    select(next, move === 0);
  }
  const filesButton = button({
    label: "Where they're kept",
    glyph: "folder",
    small: true,
    tone: "ghost",
    onclick: event => catalog && openPromptFiles(event.currentTarget, { activity, sources: catalog.sources, onCreate: create }),
  });
  // The CLI has no command that adds one prompt: a new one is typed into the file of the place being looked at, or into your own when that place is built in.
  const newButton = button({
    label: "New prompt",
    glyph: "plus",
    small: true,
    tone: "ghost",
    title: "Opens the prompts file in a text editor. Add a named entry and it shows up here.",
    onclick: () => {
      const record =
        catalog?.sources.find(candidate => candidate.source === source && canChange(candidate)) ??
        catalog?.sources.find(candidate => candidate.source === "user");
      if (record) editFile(activity, editTarget(record));
    },
  });

  async function create(record: Wire.PromptCatalogSource) {
    try {
      if (!(await createPromptFile(activity, record))) return;
      setSource(record.source);
      markStale();
    } catch (cause) {
      const error = asError(cause);
      toast(error.message);
    }
  }

  // A deliberate pick (a click, Enter, or a link) also moves a narrow window over to the reader and puts the prompt in the address.

  const groups = groupChips(within, group, setGroup);
  const options: [string, string][] = [
    [EVERYTHING, "All · " + prompts.length],
    ...(catalog?.sources ?? []).map((record): [string, string] => [record.source, sourceLabel(record.source) + " · " + record.prompt_count]),
  ];
  const panel = useLivePanel<Wire.PromptCatalog>({
    title: "Saved prompts",
    path: "agents run-prompt",
    extra: ["--list", "--json"],
    tunable: false,
    className: "prompts-panel",
    actions: (
      <>
        <div className="prompt-places">{catalog && <Segments options={options} chosen={source} onPick={setSource} />}</div>
        {agentButton(
          activity,
          { title: "Saved prompts", commands: ["agents run-prompt"], settings: "prompts", ideas: ["Save a prompt that …"] },
          { small: true },
        )}
        {newButton}
        {filesButton}
      </>
    ),
    render(data, { setCount }) {
      setCatalog(data);
      setCount(plural(data.prompts.length, "prompt") + " from " + plural(data.sources.filter(record => record.exists).length, "place"));
      return null;
    },
    children: () =>
      catalog && (
        <div className="prompts">
          <div className="prompt-tools" onKeyDown={step}>
            <Search label="Search prompts" text={filter} change={search} />
            {!!groups.length && <div className="prompt-groups">{groups}</div>}
          </div>
          <div className={"prompt-panes" + (shown.length ? "" : " empty")} data-pane={reader ? "reader" : "list"}>
            <div className="prompt-list" ref={list} role="listbox" aria-label="Saved prompts" onKeyDown={step}>
              {shown.map(prompt => promptRow(prompt, { term, chosen: prompt === current, onPick: picked => select(picked, true) }))}
            </div>
            {current ? (
              <PromptReader
                activity={activity}
                tools={tools}
                prompt={current}
                term={term}
                onBack={() => {
                  read(false);
                  history.replaceState(null, "", ADDRESS);
                }}
              />
            ) : (
              <div className="prompt-blank">{emptyNotice({ catalog, source, term, onCreate: create, onShowAll: showAll })}</div>
            )}
          </div>
        </div>
      ),
  });
  return <div className="agents-section">{panel.view}</div>;
}
