import { type DeleteFiles, createTicks, withIds } from "./delete_ticks";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { HttpError, state } from "../../../../scripts/state";
import "../../../styles/vault_delete.css";
import { h } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { markStale } from "../../data";
import { openSheet } from "../../overlays";
import { button, emojiTile, notice, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { planRemoval, readTree, removeTicked } from "./delete_api";
import { confirmRemoval } from "./delete_confirm";
import { doneView } from "./delete_done";
import { createSummary } from "./delete_summary";
import { createTree } from "./delete_tree";
import { CHECK_PATH, COPY_PATH, PATH, countsText, thingsOf } from "./delete_words";
import { busyButton, loadProblem, showInList } from "./tools_kit";
import { kindOf } from "./words";

// This view's stylesheet comes with it, on its first use, the way its script does. The view waits for it, so it is never drawn bare.

// Remove a secret, as a side sheet: a job with a start and an end. The vault is a tree to tick at any of its three levels, in any of its
// files, with a running account beside it of what goes and what that leaves behind. The server works that account out with the command's own
// rules and does the removing with the command's own code; no value is read into the page. A removal from a file of the person's own
// choosing goes to the command's own form.
export function open({ activity, tools }: Pick<AppContext, "activity" | "tools">, { preset }: { preset: Preset }) {
  if (preset.custom_path) return tools.open(PATH, { plain: true, preset });
  const node = state.nodes.get(PATH)!;
  const place = { ...PLACES.vault, title: titleOf(node), commands: [PATH], about: "Removes whole logins, single secrets or single values from a vault file, after showing what goes and what that leaves behind. No copy is kept of what is removed." };
  const sheet = openSheet({ label: titleOf(node), wide: true });
  sheet.panel.classList.add("vault-delete-sheet");
  const ticks = createTicks();
  // The vault files that can be read and hold a login, the server's account of removing what is ticked now, and the request for one under way.
  let files: DeleteFiles = [];
  let plan: Wire.VaultRemovalReceipt | null = null;
  let asking: AbortController | null = null;
  let fits: string[] = [];

  const body = h("div", { class: "vault-delete-body" }, skeleton(5, "row"));
  const arrival = h("p", { class: "vault-delete-arrival", hidden: true });
  const problem = h("span", { class: "tool-problem", role: "alert" });
  // The button is set again once it has let go: whether there is something to remove is this sheet's to say, not the button's.
  const go = busyButton({ label: "Remove", glyph: "trash", tone: "danger" }, () => remove().finally(() => setTimeout(paintFoot)));
  const leave = (action: () => void) => () => {
    sheet.close();
    action();
  };
  const tree = createTree({ ticks, onChange: replan, onCheck: leave(() => tools.open(CHECK_PATH)) });
  const summary = createSummary({
    // The copy tool takes whole logins from one file, which it is told by kind: the file of a workspace's member is chosen there by hand.
    onCopy: (file) => tools.open(COPY_PATH, { preset: file.source.includes(":") ? {} : { secrets_source: kindOf(file.source), entry_indices: file.logins.map((login) => login.index).join(" ") } }),
    onClear() {
      ticks.clear();
      tree.sync();
      replan();
    },
  });
  const lede = h("p", { text: "Tick what should go: a whole login, one of its secrets, or a single value. Only names are shown, and nothing is removed until you confirm." });
  sheet.body.append(h("header", { class: "tool-head" }, emojiTile(node.icon || "🧹", node.path, 56), h("div", {}, h("span", { class: "overline", text: "Vault" }), h("h1", { text: titleOf(node) }), lede)), body);
  sheet.foot.append(agentButton(activity, place), problem, button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with every option it has", onclick: () => tools.open(PATH, { plain: true }) }), button({ label: "Cancel", onclick: () => sheet.close() }), go);

  // The logins and secrets that go without having been ticked themselves, by file and place: everything in them was ticked piece by piece.
  const carried = () =>
    new Set(
      files.flatMap((file) =>
        file.logins.flatMap((login) => [
          ...(ticks.carried(login) ? [`${file.name}\n${login.index}`] : []),
          ...login.secrets.filter((secret) => ticks.carriedSecret(secret)).map((secret) => `${file.name}\n${login.index}\n${secret.index}`),
        ]),
      ),
    );

  function paintFoot() {
    go.disabled = !plan;
    go.querySelector("span")!.textContent = plan ? `Remove ${countsText(thingsOf(plan))}` : "Remove";
    go.title = plan ? "You are shown what goes, by name, and asked once more" : ticks.any() ? "Working out what would go" : "Tick what should go first";
  }

  // The account is asked for again after every tick. An answer to an earlier question is dropped, and the button waits for the latest.
  async function replan() {
    problem.textContent = "";
    asking?.abort();
    plan = null;
    paintFoot();
    if (!ticks.any()) return summary.showNothing();
    const mine = (asking = new AbortController());
    try {
      const answer = await planRemoval(ticks.request(files), mine.signal);
      if (mine.signal.aborted) return;
      plan = answer;
      summary.showPlan(plan, carried());
    } catch (error) {
      if (mine.signal.aborted) return;
      if (error instanceof HttpError && (error.status === 409 || error.status === 404)) return reread("A vault file changed on disk, so the vault was read again.");
      summary.showProblem(error instanceof Error ? error.message : String(error));
    }
    paintFoot();
  }

  // A vault file changed since it was read. Everything is read again, and what was ticked in a file that changed is let go: a place in the
  // file no longer means the same secret.
  async function reread(message: string) {
    const dropped = await load(false);
    problem.textContent = dropped ? `${message} What was ticked in the file that changed is unticked.` : message;
    // The message is the foot's, where the button is; the tree it speaks of is brought back to its top.
    tree.search.input.focus({ preventScroll: true });
  }

  async function remove() {
    if (!plan) return;
    const told = `The web UI is asking the person to confirm removing ${countsText(thingsOf(plan))} from the vault. It cannot be undone and no copy is kept.`;
    if (!(await confirmRemoval({ plan, carried: carried(), ask: agentButton(activity, { ...place, notes: [...PLACES.vault.notes, told], ideas: ["Explain what this would do before I decide"] }, { small: true }) }))) return;
    try {
      const receipt = await removeTicked(ticks.request(files));
      markStale();
      ticks.clear();
      plan = null;
      body.replaceChildren(doneView(receipt));
      lede.hidden = true;
      sheet.foot.replaceChildren(
        agentButton(activity, place),
        h("span", { class: "spacer" }),
        button({ label: "Remove more", onclick: leave(() => open({ activity, tools }, { preset: {} })) }),
        button({ label: "Show the Vault list", onclick: leave(() => showInList({})) }),
        button({ label: "Done", tone: "primary", onclick: () => sheet.close() }),
      );
    } catch (error) {
      if (!(error instanceof HttpError) || (error.status !== 409 && error.status !== 404)) return void (problem.textContent = error instanceof Error ? error.message : String(error));
      markStale();
      await reread("Nothing was removed: a vault file changed on disk after it was read here. The vault was read again.");
    }
  }

  // What the view was opened with, once the server has said which secrets it selects: one match, or every match when all were asked for, is
  // ticked on arrival. Several where one was meant are shown and left for the person to tick.
  function arrive(answer: Wire.VaultDeleteTree) {
    const places = new Map(files.flatMap((file) => file.logins.flatMap((login) => login.secrets.map((secret) => [`${file.name}\n${login.index}\n${secret.index}`, secret] as const))));
    const found = answer.matches.map((match) => [places.get(`${match.source}\n${match.login}\n${match.secret}`), match.keys] as const).filter((pair): pair is readonly [NonNullable<typeof pair[0]>, string[]] => !!pair[0]);
    fits = found.map(([secret]) => secret.id);
    // A match names the values meant in it: all of them is the secret itself, as the command removes it when no value is named.
    if (answer.asked === "ticked") for (const [secret, keys] of found) (keys.length < secret.values.length ? keys.forEach((key) => ticks.setValue(secret, key, true)) : ticks.setSecret(secret, true));
    arrival.hidden = answer.asked === "";
    arrival.textContent = {
      "": "",
      ticked: "What was asked for is ticked already. Look it over, and untick anything that should stay.",
      several: `${plural(found.length, "secret")} fit what was asked for, where one was meant. They are shown below: tick the ones to remove.`,
      nothing: "Nothing in the vault fits what was asked for, so nothing is ticked.",
    }[answer.asked];
  }

  // Resolves to whether ticks were let go because their file changed.
  async function load(first: boolean) {
    let answer;
    try {
      answer = await readTree(first ? preset : {});
    } catch (error) {
      plan = null;
      paintFoot();
      body.replaceChildren(loadProblem(error, { retry: () => load(first), tools, path: PATH }));
      return false;
    }
    const there = withIds(answer.files.filter((file) => file.exists && (file.problem || file.logins.length > 0)));
    files = there.filter((file) => !file.problem);
    const dropped = ticks.keep(files);
    if (there.length === 0) {
      body.replaceChildren(notice({ glyph: "lock", title: "There is nothing to remove", body: "No vault file here holds a login yet. Logins are added on the Vault page.", action: button({ label: "Open the Vault page", onclick: leave(() => showInList({})) }) }));
      replan();
      return dropped;
    }
    if (first) arrive(answer);
    body.replaceChildren(arrival, h("div", { class: "vault-delete-columns" }, tree.element, summary.element));
    tree.show(there, { fits, narrow: first && answer.asked === "several" });
    replan();
    if (first) tree.search.input.focus({ preventScroll: true });
    if (first) tree.reveal();
    return dropped;
  }

  sheet.foot.hidden = false;
  paintFoot();
  load(true);
}
