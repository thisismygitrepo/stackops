import { h, icon } from "/assets/scripts/dom.js";
import { openPopover } from "../../overlays.js";
import { showInList } from "./tools_kit.js";
import { placeLabel } from "./words.js";

// "Which ones": the logins or secrets a figure counts, in a box at the figure, so a number on this page is never the end of the road. Each
// line goes to its login in the list on the Vault page. `rows` are rows of the model; a row with a `secret` is listed as that secret.
// `note(row)` adds what the figure knows about one, such as the name it is about.
export function openWhich(anchor, { title, lede, rows, note }) {
  const several = new Set(rows.map((row) => row.source)).size > 1;
  const line = (row) => {
    const under = [row.secret, several && placeLabel(row.source)].filter(Boolean).join(" · ");
    const said = note?.(row);
    return h(
      "button",
      { class: "vault-stats-which-row", type: "button", title: "Show this login in the list on the Vault page", onclick: () => showInList({ key: row.key }) },
      h("span", { class: "vault-stats-which-text" }, h("strong", {}, row.login, row.account && h("span", { class: "dim", text: ` · ${row.account}` })), under && h("span", { text: under })),
      said && h("em", { text: said }),
      icon("arrow", 13),
    );
  };
  return openPopover(anchor, h("div", { class: "vault-stats-which" }, h("header", {}, h("h3", { text: title }), lede && h("p", { text: lede })), h("div", { class: "vault-stats-which-rows" }, rows.map(line))), { align: "start" });
}
