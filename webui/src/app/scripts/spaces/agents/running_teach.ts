import type { AppContext } from "../../context";
import { h, toast } from "../../../../scripts/dom";
import { asError, on } from "../../../../scripts/state";
import { createCombo } from "../../combo";
import { query } from "../../data";
import { avatar, pill, sectionHead } from "../../widgets";

type Skill = { name: string; group: string; source: string };

// The panel under the list of running agents: what they can be given, a skill or a tool server, each picked from the catalogs.
// `show` is for each time the Running tab is shown.
export function createTeachPanel(tools: AppContext["tools"]) {
  let skills: Promise<Skill[]> | null = null;
  const skillCombo = createCombo({
    large: true, glyph: "sparkle", label: "Add a skill", placeholder: "Add a skill — type to search", emptyText: "No skill matches that.",
    suggest: async (text: string) => {
      // Asked once and kept, failure included: a list that did not load says so once and reads as empty, instead of running again on every keystroke.
      skills ??= query<Record<string, Omit<Skill, "name">>>(["agents", "add-skill", "--list", "--json"]).then(
        ({ json }) => Object.entries(json ?? {}).map(([name, detail]) => ({ name, ...detail })),
        (error: Error) => {
          toast(`The skill list didn't load: ${error.message}`);
          return [];
        },
      );
      const word = text.trim().toLowerCase();
      return (await skills)
        .filter((skill) => `${skill.name} ${skill.group} ${skill.source}`.toLowerCase().includes(word))
        .map((skill) => ({ value: skill.name, label: skill.name, hint: skill.source, lead: avatar(skill.name, 32), trail: pill(skill.group, ""), fill: false }));
    },
    onPick: (option) => {
      skillCombo.setValue("");
      skillCombo.input.blur();
      tools.open("agents add-skill", { preset: { skill_name: option.value } });
    },
  });

  const servers = h("div", { class: "chip-row" });
  let asked = false;
  async function loadServers() {
    asked = true;
    try {
      const { json } = await query<string[]>(["agents", "add-mcp", "--list", "--json"]);
      const names = Array.isArray(json) ? json : [];
      servers.replaceChildren(
        ...names.map((name: string) => h("button", { class: "chip-button", type: "button", onclick: () => tools.open("agents add-mcp", { preset: { requested_mcp_servers: name } }) }, h("span", { text: name }))),
        ...(names.length === 0 ? [h("span", { class: "dim", text: "No tool servers in your catalogs yet." })] : []),
      );
    } catch (cause) {
      const error = asError(cause);
      servers.replaceChildren(h("span", { class: "dim", text: `The server list didn't load: ${error.message}` }));
      asked = false;
    }
  }

  const element = h(
    "section",
    { class: "panel" },
    h("header", { class: "panel-head" }, h("h2", { text: "Teach them something" })),
    h("div", { class: "panel-body teach" }, h("div", {}, sectionHead("Skills"), skillCombo.element), h("div", {}, sectionHead("Tool servers"), servers)),
  );
  // Both lists come from catalogs that a finished run or a saved file may have changed, so they are asked for again when the data is marked stale.
  on("data-stale", () => {
    skills = null;
    asked = false;
    if (!element.closest("[hidden]")) loadServers();
  });

  return { element, show: () => !asked && loadServers() };
}
