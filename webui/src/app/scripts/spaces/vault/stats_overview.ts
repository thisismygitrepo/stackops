import { type StatsRow, type StatsSecret, type shape, within } from "./stats_model";
import type { AppContext } from "../../context";
import "../../../styles/vault_stats.css";
import { h } from "../../../../scripts/dom";
import { rise } from "../../motion";
import { button, callout, notice, segmented, skeleton } from "../../widgets";
import { plural } from "../../words";
import { createAgeing } from "./stats_ageing";
import { createNotes, createOdd } from "./stats_care";
import { createGlance } from "./stats_glance";
import { createLabels } from "./stats_labels";
import { createLargest, createRepeated } from "./stats_names";
import { ADD_PATH, INIT_PATH, ROTATE_PATH, VALIDATE_PATH } from "./stats_words";
import { showInList } from "./tools_kit";
import { EVERYWHERE, kindOf, placeLabel } from "./words";

// The view's stylesheet comes with the view, on its first use, the way its script does. The view waits for it, so it is never drawn bare.

const fileWords = (name: string) => (name.includes(":") ? `The vault file of ${name.split(":")[1]}` : kindOf(name) === "user" ? "Your vault file" : "This project's vault file");

// What the vault holds, as one view without a head of its own, so it can stand wherever the vault is looked at: how much there is and in which
// file, when each secret is due for replacement, the labels as a way in, and what is worth tidying. It shows `shape`d counts (stats_model.ts)
// and changes nothing itself: a login opens in the list on the Vault page, a secret is replaced by its own tool, a file is checked by its own.
export function createOverview({ tools }: Pick<AppContext, "tools">) {
  const reveal = (target: HTMLElement) => target.scrollIntoView({ behavior: "smooth", block: "start" });
  const show = (row: StatsRow) => showInList({ key: row.key });
  const check = () => tools.open(VALIDATE_PATH);
  // The tool must find exactly one secret. Two logins can share a name, so the account goes along as a search word where it can be one.
  const replace = (row: StatsSecret) => tools.open(ROTATE_PATH, { preset: { login_name: row.login, secret_name: row.secret, secrets_source: kindOf(row.source), ...(row.account && !/\s/.test(row.account) && { terms: row.account }) } });

  const ageing = createAgeing({ onShow: show, onReplace: replace });
  const repeated = createRepeated();
  const glance = createGlance({ onLogins: () => showInList({}), onSecrets: () => reveal(ageing.element), onNames: () => reveal(repeated.element), onCheck: check });
  const labels = createLabels();
  const largest = createLargest({ onShow: show });
  const odd = createOdd({
    onRecords: () => {
      ageing.narrow("partial");
      reveal(ageing.element);
    },
  });
  const notes = createNotes();
  const places = h("div", { class: "vault-stats-places" });
  const unread = h("div", { class: "vault-stats-unread" });
  const blank = h("div", { class: "vault-stats-blank" }, skeleton(3, "card"));
  const body = h("div", { class: "vault-stats-body", hidden: true }, glance.element, ageing.element, labels.element, h("div", { class: "vault-stats-pair" }, largest.element, repeated.element), h("div", { class: "vault-stats-pair" }, odd.element, notes.element));
  const element = h("div", { class: "vault-stats" }, places, unread, blank, body);
  let model: ReturnType<typeof shape>;
  let scope = EVERYWHERE;
  let risen = false;
  // The choice of file, and the captions it was made with: it is only made again when those change, so a press on it keeps the focus.
  let picker: ReturnType<typeof segmented<string>> | null = null;
  let pickerCaptions = "";

  function paint() {
    const there = model.files.filter((file) => file.exists);
    const broken = there.filter((file) => file.problem);
    const filled = there.filter((file) => !file.problem);
    body.hidden = filled.length === 0;
    blank.hidden = filled.length > 0;
    unread.replaceChildren(
      ...(filled.length === 0 ? [] : broken).map((file) =>
        callout({ tone: "bad", title: `${fileWords(file.name)} cannot be read, so nothing in it is counted`, text: file.problem, extra: button({ label: "See what is wrong", small: true, title: "Opens the check of the vault files, which says what is wrong and where", onclick: check }) }),
      ),
    );
    if (filled.length === 0) {
      places.replaceChildren();
      pickerCaptions = "";
    }
    if (there.length === 0) {
      blank.replaceChildren(
        notice({
          glyph: "lock", title: "There is no vault file yet",
          body: "Once a vault file holds a login, this page shows how much it holds, which secrets are due for replacement, and what is worth tidying.",
          action: h("div", { class: "dialog-actions" }, button({ label: "Create a vault file", glyph: "plus", tone: "primary", onclick: () => tools.open(INIT_PATH) }), button({ label: "Add a secret", onclick: () => tools.open(ADD_PATH) })),
        }),
      );
      return;
    }
    if (filled.length === 0) {
      blank.replaceChildren(
        notice({
          glyph: "alert", tone: "bad", title: broken.length === 1 ? `${fileWords(broken[0].name)} cannot be read` : `${broken.length} vault files cannot be read`,
          body: `Nothing in a file that cannot be read is counted. ${broken.length === 1 ? broken[0].problem : "The check of the vault files says what is wrong with each, and where."}`,
          action: button({ label: "See what is wrong", tone: "primary", onclick: check }),
        }),
      );
      return;
    }
    if (!filled.some((file) => file.name === scope)) scope = EVERYWHERE;
    // A choice of file is only offered when the logins come from more than one.
    const choices: [string, string][] = [[EVERYWHERE, `All · ${plural(model.logins.length, "login")}`], ...filled.map<[string, string]>((file) => [file.name, `${placeLabel(file.name)} · ${model.logins.filter((row) => row.source === file.name).length}`])];
    if (!picker || JSON.stringify(choices) !== pickerCaptions) {
      pickerCaptions = JSON.stringify(choices);
      picker = segmented(choices, (value) => {
        scope = value;
        paint();
      });
      places.replaceChildren(...(filled.length > 1 ? [picker.element] : []));
    }
    picker.set(scope);
    const view = within(model, scope);
    glance.paint({ model, view, scope });
    ageing.paint({ model, view });
    labels.paint(view);
    largest.paint(view);
    repeated.paint(view);
    odd.paint(view);
    notes.paint(view);
    if (!risen) rise(body);
    risen = true;
  }

  return {
    element,
    paint(given: ReturnType<typeof shape>) {
      model = given;
      paint();
    },
    // What whoever sent the person here asked to see: one file's share (`user` or `workspace`), and the secrets of one standing.
    aim({ place, standing }: { place?: string; standing?: string }) {
      if (!model) return;
      if (place) scope = model.files.some((file) => file.name === place && file.exists && !file.problem) ? place : EVERYWHERE;
      if (place) paint();
      if (standing) ageing.narrow(standing);
      if (standing) requestAnimationFrame(() => reveal(ageing.element));
    },
  };
}
