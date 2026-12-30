import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { HttpError, state } from "../../../../scripts/state";
import "../../../styles/vault_add.css";
import { h, tildify } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { markStale } from "../../data";
import { confirmAction, openDialog } from "../../overlays";
import { button, emojiTile, iconButton, notice, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { readState, saveSecret } from "./add_api";
import { doneView } from "./add_done";
import { createForm } from "./add_form";
import { listed } from "./add_login";
import { busyButton, loadProblem, showInList } from "./tools_kit";
import { kindOf, valueCount } from "./words";

const PATH = "devops vault add";
const LOAD_PATH = "devops vault load";
const SOURCES: Record<string, string> = { workspace: "workspace", w: "workspace", user: "user", u: "user" };
// What the command can be asked for that this view does not do: take the login from a file, print the format of one, or only check one.
const FORM_ONLY = ["input_path", "schema", "json_output", "non_interactive", "dry_run"];
const GO_LABELS = { new: "Add to the vault", join: "Add to this login", replace: "Replace this login" };
const ABOUT = "A form that adds one secret to a login in a vault file, or replaces a login. It names the values the way programs look for them, fills its rows from pasted .env lines, and says what saving will change before it saves.";
const IDEAS = ["What should I call this value so my program finds it?", "Keep this project's vault file out of Git"];


// Add a secret: a window over the page, like the Vault page's own form for a login and built from that form's rows, since what is typed here
// is a secret and must not be lost to a stray click or to Escape. A side sheet closes on both.
// `preset` holds values by the command's parameter names (`secrets_source`, `custom_path`, `replace`) and, for the callers that know which
// secret they want added, by the names its sibling commands give them: `login_name`, `secret_name` and `keys`, the names of its values.
export async function open({ activity, tools }: Pick<AppContext, "activity" | "tools">, { preset }: { preset: Preset }) {
  if (FORM_ONLY.some((name) => preset[name])) return tools.open(PATH, { plain: true, preset });
  const node = state.nodes.get(PATH)!;
  let dirty = false;
  let form: ReturnType<typeof createForm>;

  const leave = (next?: () => void) => confirmAction({ title: "Leave without saving?", body: "What you typed for this secret has not been saved.", confirm: "Discard", tone: "danger" }).then((yes) => yes && (dialog.close(), next?.()));
  const dialog = openDialog({
    label: titleOf(node), size: "vault-add-dialog", holdsWork: () => dirty,
    canDismiss: () => {
      if (dirty) leave();
      return !dirty;
    },
  });
  const warnUnsaved = (event: BeforeUnloadEvent) => dirty && event.preventDefault();
  window.addEventListener("beforeunload", warnUnsaved);
  dialog.closed.then(() => window.removeEventListener("beforeunload", warnUnsaved));

  const main = h("div", { class: "vault-add-main" }, h("div", { class: "vault-add-form" }, skeleton(5, "row")));
  const problem = h("span", { class: "tool-problem", role: "alert" });
  const go = busyButton({ label: GO_LABELS.new, glyph: "check", tone: "primary" }, store);
  const foot = h(
    "footer",
    { class: "vault-add-foot" },
    agentButton(activity, { ...PLACES.vault, title: titleOf(node), commands: [PATH], about: ABOUT, ideas: IDEAS }),
    problem,
    button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with every option it has", onclick: () => tools.open(PATH, { plain: true }) }),
    button({ label: "Cancel", onclick: () => dialog.dismiss() }),
    go,
  );
  dialog.body.append(
    h(
      "header",
      { class: "file-head" },
      emojiTile(node.icon || "➕", node.path, 46),
      h("div", { class: "file-title" }, h("span", { class: "overline", text: "Vault" }), h("h2", { text: titleOf(node) }), h("p", { class: "vault-add-lede", text: "Keep a key, a token or a password, named the way programs look for it." })),
      iconButton("close", "Close", () => dialog.dismiss()),
    ),
    main,
    foot,
  );
  dialog.panel.addEventListener("keydown", (event) => event.key === "Enter" && (event.metaKey || event.ctrlKey) && go.click());
  go.disabled = true;

  function build(sources: Wire.VaultAddPlace[]) {
    form = createForm({
      sources,
      onTyped: () => (dirty = true),
      onPlan: (plan) => (go.querySelector("span")!.textContent = GO_LABELS[plan.who.how]),
      onList: (term) => (dirty ? leave(() => showInList({ term })) : (dialog.close(), showInList({ term }))),
    });
    // What went wrong with the last try stays until the person does something about it.
    for (const happening of ["input", "click"]) form.element.addEventListener(happening, () => (problem.textContent = ""));
    main.replaceChildren(form.element, form.rail);
  }

  async function store() {
    const plan = form.read();
    problem.textContent = plan.problem?.[0] ?? "";
    if (plan.problem) return form.attend(plan.problem[1]);
    const { how, match } = plan.who;
    const sure = how !== "replace" || (await confirmAction({
      title: `Replace ${plan.who.name}?`, confirm: "Replace it", tone: "danger",
      body: `Its ${plural(match.secrets.length, "secret")} (${listed(match.secrets.map((secret) => secret.name))}) and ${plural(valueCount(match), "value")} are removed from ${tildify(plan.place.path, state.boot.home)}, and what you entered takes their place. This cannot be undone.`,
    }));
    if (!sure) return;
    try {
      const saved = await saveSecret(plan.body);
      dirty = false;
      markStale();
      const done = doneView({
        plan, saved,
        onList: () => (dialog.close(), showInList({ key: `${plan.place.name}\n${saved.index}` })),
        onLoad: () => (dialog.close(), tools.open(LOAD_PATH, { preset: { secrets_source: kindOf(plan.place.name), login_name: plan.who.name, secret_name: plan.secret.name } })),
        onAgain: () => (dialog.close(), open({ activity, tools }, { preset: { custom_path: saved.path } })),
        onClose: () => dialog.close(),
      });
      main.replaceChildren(done.body);
      foot.replaceChildren(...done.foot);
      dialog.panel.classList.add("vault-add-short");
      // The box the focus was in is gone with the form.
      done.foot.at(-1)!.focus();
    } catch (error) {
      problem.textContent = error instanceof Error ? error.message : String(error);
      // The file is not the one the view described. It is read again, so what the view says is true of the file as it is now; what was typed stays.
      if (error instanceof HttpError && error.status === 409) await load(true);
    }
  }

  // `again` reads the files anew under a form that is already filled in, after a save found them changed.
  async function load(again: boolean) {
    let answer;
    try {
      answer = await readState();
    } catch (error) {
      if (again) problem.textContent = error instanceof Error ? error.message : String(error);
      else main.replaceChildren(loadProblem(error, { retry: () => load(false), tools, path: PATH }));
      dialog.panel.classList.toggle("vault-add-short", !again);
      return;
    }
    const usable = answer.sources.filter((source) => !source.problem);
    const byPath = !!preset.custom_path ? usable.find((source) => [source.path, tildify(source.path, state.boot.home)].includes(preset.custom_path)) : undefined;
    // A file of the person's own choosing is not one of this folder's vault files: the command's own form takes any file.
    if (preset.custom_path && !byPath && !again) return (dialog.close(), tools.open(PATH, { plain: true, preset }));
    go.disabled = usable.length === 0;
    dialog.panel.classList.toggle("vault-add-short", usable.length === 0);
    if (usable.length === 0) {
      dirty = false;
      const repair = h("a", { class: "btn small", href: "#/vault/file" }, h("span", { text: "See the vault file" }));
      return main.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "No vault file here can be read", body: "A secret is kept in a vault file, and something is wrong with every one this folder has. Repair the file first: its page says what is wrong, and where.", action: repair }));
    }
    const wanted = again ? form.where() : (byPath?.name ?? SOURCES[preset.secrets_source] ?? "user");
    if (!again) build(answer.sources);
    form.show(answer.sources, (usable.find((source) => source.name === wanted) ?? usable.find((source) => source.name === "user") ?? usable[0]).name);
    if (again) return;
    form.begin({
      replace: preset.replace === "on",
      secretName: typeof preset.secret_name === "string" ? preset.secret_name : "",
      keys: [preset.keys ?? []].flat().filter((key) => typeof key === "string" && key),
      name: [preset.login_name, preset.name].find((given) => typeof given === "string" && given) ?? "",
    });
  }

  await load(false);
}
