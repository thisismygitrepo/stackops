import { useState, useEffect } from "react";
import { guardedDialog, useGuard, type DialogActions } from "./guarded_dialog";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { HttpError, state } from "../../../../scripts/state";
import "../../../styles/vault_add.css";
import { tildify } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { markStale } from "../../data";
import { confirmAction } from "../../overlays";
import { button, emojiTile, iconButton, notice, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { readState, saveSecret } from "./add_api";
import { doneView } from "./add_done";
import { useAddForm } from "./add_form";
import { listed } from "./add_login";
import { useLifetime, useRead } from "../../use_read";
import { shortcut, loadProblem, showInList } from "./tools_kit";
import { kindOf, valueCount } from "./words";

const PATH = "devops vault add";
const LOAD_PATH = "devops vault load";
const SOURCES: Record<string, string> = { workspace: "workspace", w: "workspace", user: "user", u: "user" };
// What the command can be asked for that this view does not do: take the login from a file, print the format of one, or only check one.
const FORM_ONLY = ["input_path", "schema", "json_output", "non_interactive", "dry_run"];
const GO_LABELS = { new: "Add to the vault", join: "Add to this login", replace: "Replace this login" };
const LEDE = "Keep a key, a token or a password, named the way programs look for it.";
const ABOUT =
  "A form that adds one secret to a login in a vault file, or replaces a login. It names the values the way programs look for them, fills its rows from pasted .env lines, and says what saving will change before it saves.";
const IDEAS = ["What should I call this value so my program finds it?", "Keep this project's vault file out of Git"];

type Options = { context: Pick<AppContext, "activity" | "tools">; preset: Preset };
type Success = { saved: Wire.VaultAdded; plan: Parameters<typeof doneView>[0]["plan"] };

export function open(context: Options["context"], { preset }: { preset: Preset }) {
  if (FORM_ONLY.some(name => preset[name])) return context.tools.open(PATH, { plain: true, preset });
  return guardedDialog(titleOf(state.nodes.get(PATH)!), "vault-add-dialog", "What you typed for this secret has not been saved.", props => (
    <Add {...props} context={context} preset={preset} />
  ));
}

function Add(props: Options & DialogActions) {
  const {
    context,
    context: { activity, tools },
    preset,
    leave,
    close,
  } = props;
  const node = state.nodes.get(PATH)!;
  const { data, error, refresh } = useRead(readState);
  const [success, setSuccess] = useState<Success>();
  const usable = data?.sources.filter(source => !source.problem);
  const choice = preset.custom_path
    ? usable?.find(source => [source.path, tildify(source.path, state.boot.home)].includes(preset.custom_path))
    : undefined;
  useEffect(() => {
    if (data && preset.custom_path && !choice) {
      close();
      tools.open(PATH, { plain: true, preset });
    }
  }, [data, choice, preset, close, tools]);
  const wanted = choice?.name ?? SOURCES[preset.secrets_source] ?? "user";
  const first = usable?.find(source => source.name === wanted) ?? usable?.find(source => source.name === "user") ?? usable?.[0];
  const header = (
    <>
      {iconButton("close", "Close", () => leave(), { className: "icon-btn sheet-close" })}
      <header className="tool-head vault-add-head">
        {emojiTile(node.icon || "➕", node.path, 56)}
        <div>
          <span className="overline">Vault</span>
          <h1>{titleOf(node)}</h1>
          {!success && <p>{LEDE}</p>}
        </div>
      </header>
    </>
  );
  const ask = agentButton(activity, { ...PLACES.vault, title: titleOf(node), commands: [PATH], about: ABOUT, ideas: IDEAS });
  if (success) {
    const { plan, saved } = success;
    const done = doneView({
      plan,
      saved,
      onList: () => {
        close();
        showInList({ key: plan.place.name + "\n" + saved.index });
      },
      onLoad: () => {
        close();
        tools.open(LOAD_PATH, { preset: { secrets_source: kindOf(plan.place.name), login_name: plan.who.name, secret_name: plan.secret.name } });
      },
      onAgain: () => {
        close();
        open(context, { preset: { custom_path: saved.path } });
      },
      onClose: close,
    });
    return (
      <>
        {header}
        <div className="vault-add-main vault-add-short">{done.body}</div>
        <footer className="sheet-foot">
          {ask}
          {done.foot}
        </footer>
      </>
    );
  }
  if (first && data)
    return (
      <>
        {header}
        <Editor {...props} initial={first.name} sources={data.sources} done={setSuccess} ask={ask} />
      </>
    );
  const repair = (
    <a className="btn small" href="#/vault/file">
      See the vault file
    </a>
  );
  return (
    <>
      {header}
      <div className={`vault-add-main${error || data ? " vault-add-short" : ""}`}>
        {error ? (
          loadProblem(error, { retry: refresh, tools, path: PATH })
        ) : data ? (
          notice({
            glyph: "alert",
            tone: "bad",
            title: "No vault file here can be read",
            body: "A secret is kept in a vault file, and something is wrong with every one this folder has. Repair the file first.",
            action: repair,
          })
        ) : (
          <div className="vault-add-form">{skeleton(5, "row")}</div>
        )}
      </div>
      <footer className="sheet-foot">
        {ask}
        <span className="spacer" />
        {button({ label: "Close", onclick: () => leave() })}
      </footer>
    </>
  );
}

function Editor({
  preset,
  initial,
  sources,
  done,
  ask,
  guard,
  leave,
}: Options &
  DialogActions & {
    initial: string;
    sources: Wire.VaultAddPlace[];
    done(result: Success): void;
    ask: React.ReactNode;
  }) {
  const [current, setCurrent] = useState(sources);
  const [busy, setBusy] = useState(false);
  const [problem, say] = useState("");
  const signal = useLifetime();
  const { plan, fields, dirty, attend } = useAddForm(current, initial, preset, term => leave(() => showInList({ term })));
  useGuard(guard, dirty, busy);

  async function store() {
    if (busy) return;
    if (plan.problem) {
      say(plan.problem[0]);
      attend(plan.problem);
      return;
    }
    const { how, match } = plan.who;
    if (
      how === "replace" &&
      !(await confirmAction({
        title: `Replace ${plan.who.name}?`,
        confirm: "Replace it",
        tone: "danger",
        body: `Its ${plural(match.secrets.length, "secret")} (${listed(match.secrets.map(secret => secret.name))}) and ${plural(valueCount(match), "value")} are removed from ${tildify(plan.place.path, state.boot.home)}, and what you entered takes their place. This cannot be undone.`,
      }))
    )
      return;
    setBusy(true);
    try {
      const saved = await saveSecret(plan.body);
      markStale();
      guard.busy = guard.dirty = false;
      const { who, place, due, secret } = plan;
      done({ saved, plan: { who, place, due, secret: { name: secret.name, values: secret.values.map(({ key }) => ({ key })) } } });
    } catch (error) {
      say(error instanceof Error ? error.message : String(error));
      if (error instanceof HttpError && error.status === 409) {
        try {
          const answer = await readState(signal());
          if (answer.sources.some(source => !source.problem)) setCurrent(answer.sources);
        } catch (reason) {
          say(reason instanceof Error ? reason.message : String(reason));
        }
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="vault-add-main" inert={busy} onInput={() => say("")} onClick={() => say("")} onKeyDown={shortcut(store)}>
        {fields}
      </div>
      <footer className="sheet-foot" inert={busy}>
        {ask}
        <span className="tool-problem" role="alert">
          {problem}
        </span>
        {button({ label: "Cancel", onclick: () => leave() })}
        {button({
          label: GO_LABELS[plan.who.how],
          tone: plan.who.how === "replace" ? "danger" : "primary",
          glyph: "check",
          title: "Ctrl or ⌘ with Enter does this too",
          onclick: store,
          className: busy ? "vault-tools-busy" : "",
        })}
      </footer>
    </>
  );
}
