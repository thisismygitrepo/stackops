import { type EnvPairs, looksLikeEnv } from "./add_env";
import { h } from "../../../../scripts/dom";
import { loadable } from "./add_kinds";
import { rowList, valueRow } from "./pair_rows";

type AddRow = ReturnType<typeof valueRow> & { note: HTMLElement; auto: boolean; drop(): void };
export type AddNotes = Map<AddRow, { tone: string; text: string }>;

export const NAME_RULE = "A name is made of letters, digits and underscores, and does not start with a digit.";

// The values of the secret being added: the Vault editor's own rows (pair_rows.ts), each a name and a box that covers what is typed until its
// eye is pressed. What this adds to them: a row knows whether its name was suggested (`auto`), so a starting point can rename it until the
// person names it themselves; lines of NAME=value pasted into a name box become rows; and each row has a line under it for what the view
// has to say about its name. `onLines` is handed text that was pasted as lines, `onTyped` is called for anything the person put in.
export function createValues({ onChange, onLines, onTyped }: { onChange(): void; onLines(text: string): void; onTyped(): void }) {
  const list = rowList({
    addLabel: "Add a value",
    make(given: { key: string } | null, remove): AddRow {
      const row: AddRow = {
        ...valueRow(given && { key: given.key, json: false, kept: null }, remove, { covered: true, fetchKept: null }),
        note: h("span", { class: "vault-add-row-note", hidden: true }), auto: false, drop: remove,
      };
      row.element.append(row.note);
      row.name.addEventListener("input", (event) => {
        if (event.isTrusted) row.auto = false;
      });
      row.name.addEventListener("paste", (event) => {
        const text = event.clipboardData?.getData("text") ?? "";
        if (!looksLikeEnv(text)) return;
        event.preventDefault();
        onLines(text);
      });
      return row;
    },
  });
  list.element.classList.add("vault-add-values");
  list.element.addEventListener("input", (event) => {
    if (event.isTrusted) onTyped();
    onChange();
  });

  const put = (row: AddRow, value: string) => {
    row.area.value = value;
    row.area.dispatchEvent(new Event("input"));
  };
  // A row nobody has put anything of their own into: a starting point may rename it or take it away.
  const loose = (row: AddRow) => row.auto || (row.name.value.trim() === "" && row.area.value === "");
  // How many rows the last starting point had. Rows are only added when that changes: a row the person renamed is theirs, and is not made up for.
  let arity = 0;

  return {
    element: list.element,
    // Names the rows the way a starting point has them. What was typed into a value stays in its row, under the new name.
    shape(names: string[]) {
      const free = list.rows.filter(loose);
      const grows = names.length !== arity || list.rows.length === 0;
      arity = names.length;
      names.forEach((name, position) => {
        const row = free[position] ?? (grows ? list.add(null) : null);
        if (!row) return;
        row.name.value = name;
        row.auto = true;
      });
      for (const row of free.slice(names.length)) {
        if (row.area.value === "") row.drop();
        else row.auto = false;
      }
      onChange();
    },
    // Rows from pasted lines. A name that is already a row gets the pasted value; rows left untouched make way.
    fill(pairs: EnvPairs) {
      for (const row of [...list.rows]) if (loose(row) && row.area.value === "") row.drop();
      for (const { name, value } of pairs) {
        const row = list.rows.find((candidate) => candidate.name.value.trim() === name) ?? list.add({ key: name });
        row.auto = false;
        put(row, value);
      }
      onTyped();
      onChange();
    },
    // Every row as it stands, for the view to describe: its name, whether its box is empty, and where to say something about it.
    look: () => list.rows.map((row) => ({ name: row.name.value.trim(), empty: row.area.value === "", row })),
    // The rows that hold a value, as the server takes them, and the first thing wrong as [what to say, the box to go to]. A row whose box
    // is empty is left out: a starting point offers rows, such as a passphrase, that not every secret has.
    read() {
      const rows = [];
      const seen = new Set<string>();
      let problem: [string, HTMLElement] | null = null;
      for (const row of list.rows) {
        const key = row.name.value.trim();
        if (row.area.value === "") continue;
        if (!key) problem ??= ["Give every value a name.", row.name];
        else if (!loadable(key)) problem ??= [`${key} cannot be the name of a value. ${NAME_RULE}`, row.name];
        else if (seen.has(key)) problem ??= [`${key} is listed twice.`, row.name];
        seen.add(key);
        try {
          rows.push(row.read().row);
        } catch (error) {
          problem ??= [error instanceof Error ? error.message : String(error), row.area];
        }
      }
      if (rows.length === 0) problem ??= ["Type or paste the value to keep.", list.rows[0]?.area ?? list.element.querySelector("button")!];
      return { rows, problem };
    },
    // What the view says under a row: `notes` maps a row to { tone, text }; a row that is not in it says nothing.
    remark(notes: AddNotes) {
      for (const row of list.rows) {
        const note = notes.get(row);
        row.note.hidden = !note;
        row.note.className = `vault-add-row-note ${note?.tone ?? ""}`;
        row.note.textContent = note?.text ?? "";
      }
    },
    focus: () => (list.rows.find((row) => row.area.value === "")?.area ?? list.rows[0]?.area)?.focus(),
  };
}
