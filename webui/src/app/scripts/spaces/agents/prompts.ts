import { asError } from "../../../../scripts/state";
import type * as Wire from "../../../../api/contracts";
import type { AppContext } from "../../context";
import type { Activity } from "../../activity";
import { h, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { markStale } from "../../data";
import { createLivePanel } from "../../live_panel";
import { rise } from "../../motion";
import { editFile } from "../../space_kit";
import { button, searchInput, segmented } from "../../widgets";
import { plural } from "../../words";
import { canChange, createPromptFile, editTarget, openPromptFiles, sourceLabel } from "./prompts_files";
import { EVERYTHING, emptyNotice, groupChips, groupOf, keyOf, promptRow } from "./prompts_list";
import { createPromptReader, samePrompt, titleOfPrompt } from "./prompts_reader";

const ADDRESS = "#/agents/prompts";
const STEP_KEYS: Record<string, number | undefined> = { ArrowDown: 1, ArrowUp: -1, Enter: 0 };

// Browse and read the saved prompts: a filterable list on one side, the chosen prompt in full on the other. The address is #/agents/prompts/<name>[/<place>].
export function createPromptsSection({ activity, tools }: { activity: Activity; tools: AppContext["tools"] }) {
  let catalog: { sources: Wire.PromptCatalogSource[]; prompts: (Wire.PromptCatalogEntry & { haystack: string })[] } | null = null;
  let term = "";
  let source = EVERYTHING;
  let group = EVERYTHING;
  let selected: string | null = null;
  let wanted: string[] | null = null;
  let sourcePicker: ReturnType<typeof segmented<string>> | null = null;

  const list = h("div", { class: "prompt-list", role: "listbox", "aria-label": "Saved prompts" });
  const chips = h("div", { class: "prompt-groups" });
  const places = h("div", { class: "prompt-places" });
  const blank = h("div", { class: "prompt-blank" });
  const reader = createPromptReader({
    activity, tools,
    onBack: () => {
      panes.dataset.pane = "list";
      history.replaceState(null, "", ADDRESS);
      list.querySelector(`[aria-selected="true"]`)?.scrollIntoView({ block: "center" });
    },
  });
  const panes = h("div", { class: "prompt-panes", "data-pane": "list" }, list, reader.element, blank);
  const search = searchInput({
    placeholder: "Search prompts",
    oninput: (value) => {
      term = value.trim().toLowerCase();
      paint();
    },
  });
  const filesButton = button({
    label: "Where they're kept", glyph: "folder", small: true, tone: "ghost",
    onclick: () => catalog && !filesButton.classList.contains("open") && openPromptFiles(filesButton, { activity, sources: catalog.sources, onCreate: create }),
  });
  // The CLI has no command that adds one prompt: a new one is typed into the file of the place being looked at, or into your own when that place is built in.
  const newButton = button({
    label: "New prompt", glyph: "plus", small: true, tone: "ghost", title: "Opens the prompts file in a text editor. Add a named entry and it shows up here.",
    onclick: () => {
      const record = catalog?.sources.find((candidate) => candidate.source === source && canChange(candidate)) ?? catalog?.sources.find((candidate) => candidate.source === "user");
      if (record) editFile(activity, editTarget(record));
    },
  });

  const inPlace = () => (catalog?.prompts ?? []).filter((prompt) => source === EVERYTHING || prompt.source === source);
  const shownPrompts = (within = inPlace()) => within.filter((prompt) => (group === EVERYTHING || groupOf(prompt) === group) && (!term || prompt.haystack.includes(term)));

  async function create(record: Wire.PromptCatalogSource) {
    try {
      if (!(await createPromptFile(activity, record))) return;
      source = record.source;
      markStale();
    } catch (cause) {
      const error = asError(cause);
      toast(error.message);
    }
  }

  // A deliberate pick (a click, Enter, or a link) also moves a narrow window over to the reader and puts the prompt in the address.
  function select(prompt: Wire.PromptCatalogEntry, deliberate: boolean) {
    selected = keyOf(prompt);
    for (const item of list.children) {
      if (!(item instanceof HTMLElement)) continue;
      item.setAttribute("aria-selected", String(item.dataset.key === selected));
      item.tabIndex = item.dataset.key === selected ? 0 : -1;
    }
    reader.show(prompt, term);
    if (deliberate) {
      panes.dataset.pane = "reader";
      // In a narrow window the reader takes the list's place in a page that may be scrolled far down that list.
      const stage = panel.element.closest(".stage");
      if (list.offsetParent === null && stage && reader.element.getBoundingClientRect().top < stage.getBoundingClientRect().top) reader.element.scrollIntoView({ block: "start" });
    }
    // Once the address names a prompt it follows every move (arrow keys, a search, a filter), since this tab is come back to by its address.
    // An address that is not this tab's is left alone: a list that arrives after the tab was left must not rewrite another page's.
    if (!deliberate && !location.hash.startsWith(`${ADDRESS}/`)) return;
    const twin = catalog?.prompts.some((other) => other.name === prompt.name && other.source !== prompt.source);
    history.replaceState(null, "", `${ADDRESS}/${encodeURIComponent(prompt.name)}${twin ? `/${encodeURIComponent(prompt.source)}` : ""}`);
  }

  function paint() {
    if (!catalog) return;
    const within = inPlace();
    if (group !== EVERYTHING && !within.some((prompt) => groupOf(prompt) === group)) group = EVERYTHING;
    const groups = groupChips(within, group, (value) => {
      group = value;
      paint();
    });
    chips.hidden = groups.length === 0;
    // The chips are rebuilt, so one pressed with the keyboard is given its focus back.
    const focused = document.activeElement ? [...chips.children].indexOf(document.activeElement) : -1;
    chips.replaceChildren(...groups);
    groups[focused]?.focus({ preventScroll: true });
    const shown = shownPrompts(within);
    list.replaceChildren(...shown.map((prompt) => promptRow(prompt, { term, chosen: keyOf(prompt) === selected, onPick: (picked) => select(picked, true) })));
    panes.classList.toggle("empty", shown.length === 0);
    if (shown.length > 0) return select(shown.find((prompt) => keyOf(prompt) === selected) ?? shown[0], false);
    blank.replaceChildren(emptyNotice({ catalog, source, term, onCreate: create, onShowAll: showAll }));
    // With nothing on show the address stops naming a prompt, so coming back to this tab keeps the search instead of reopening that prompt.
    if (location.hash.startsWith(`${ADDRESS}/`)) history.replaceState(null, "", ADDRESS);
  }

  function showAll() {
    term = "";
    search.input.value = "";
    source = EVERYTHING;
    group = EVERYTHING;
    sourcePicker?.set(source);
    paint();
  }

  // Waits while this tab is not on show: the next `show` asks again, and a prompt must not be opened, or missed out loud, behind another page.
  function openWanted() {
    if (!catalog || !wanted || panel.element.closest("[hidden]")) return;
    const [name, place] = wanted;
    wanted = null;
    const prompt = catalog.prompts.find((candidate) => candidate.name === name && (!place || candidate.source === place));
    if (!prompt) return toast(`There is no saved prompt called “${name}”.`);
    selected = keyOf(prompt);
    if (shownPrompts().includes(prompt)) paint();
    else showAll();
    select(prompt, true);
    const chosen = list.querySelector<HTMLElement>(`[aria-selected="true"]`);
    if (!chosen) return;
    list.scrollTop = Math.max(0, chosen.offsetTop - list.clientHeight / 3);
  }

  function step(event: KeyboardEvent) {
    const move = STEP_KEYS[event.key];
    if (!catalog || move === undefined || (move === 0 && event.currentTarget === list)) return;
    const shown = shownPrompts();
    const from = (event.currentTarget === list && event.target instanceof HTMLElement && event.target.dataset.key) || selected;
    const next = shown[Math.max(0, Math.min(shown.length - 1, shown.findIndex((prompt) => keyOf(prompt) === from) + move))];
    if (!next) return;
    event.preventDefault();
    select(next, move === 0);
    const chosen = list.querySelector<HTMLElement>(`[aria-selected="true"]`);
    if (!chosen) return;
    chosen.scrollIntoView({ block: "nearest" });
    if (event.currentTarget === list) chosen.focus();
  }
  search.input.addEventListener("keydown", step);
  list.addEventListener("keydown", step);

  const panel = createLivePanel<Wire.PromptCatalog>({
    title: "Saved prompts", path: "agents run-prompt", extra: ["--list", "--json"], tunable: false,
    actions: [places, agentButton(activity, { title: "Saved prompts", commands: ["agents run-prompt"], settings: "prompts", ideas: ["Save a prompt that …"] }, { small: true }), newButton, filesButton],
    render: (data, { setCount }) => {
      // A refresh that brings back the same prompts keeps everyone's place instead of starting the page over.
      if (typeof data === "string") throw new Error(data);
      const previous = catalog;
      const unchanged = previous && data.prompts.length === previous.prompts.length
        && data.prompts.every((entry, index) => samePrompt(previous.prompts[index], entry));
      const kept = unchanged ? [list.scrollTop, reader.scroll.scrollTop] : null;
      catalog = {
        sources: data.sources,
        prompts: unchanged ? previous.prompts : data.prompts.map((prompt) => ({ ...prompt, haystack: `${prompt.name} ${titleOfPrompt(prompt.name)} ${prompt.group ?? ""} ${prompt.description ?? ""} ${sourceLabel(prompt.source)} ${prompt.text}`.toLowerCase() })),
      };
      setCount(`${plural(catalog.prompts.length, "prompt")} from ${plural(catalog.sources.filter((record) => record.exists).length, "place")}`);
      if (!catalog.sources.some((record) => record.source === source)) source = EVERYTHING;
      sourcePicker = segmented<string>([[EVERYTHING, `All · ${catalog.prompts.length}`], ...catalog.sources.map((record): [string, string] => [record.source, `${sourceLabel(record.source)} · ${record.prompt_count}`])], (value) => {
        source = value;
        sourcePicker?.set(source);
        paint();
      });
      places.replaceChildren(sourcePicker.element);
      sourcePicker?.set(source);
      paint();
      if (!kept) rise(list);
      requestAnimationFrame(() => {
        if (kept) [list.scrollTop, reader.scroll.scrollTop] = kept;
        openWanted();
      });
      return h("div", { class: "prompts" }, h("div", { class: "prompt-tools" }, search.element, chips), panes);
    },
  });
  panel.element.classList.add("prompts-panel");

  return {
    element: h("div", { class: "agents-section" }, panel.element),
    dispose: panel.dispose,
    show(route: string[]) {
      wanted = route.length ? route : null;
      if (!wanted) panes.dataset.pane = "list";
      panel.ensure();
      sourcePicker?.set(source);
      reader.refit();
      openWanted();
    },
  };
}
