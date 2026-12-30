import { useState, useRef, useEffect, useLayoutEffect } from "react";
import { guardedDialog, useGuard, type DialogActions } from "./guarded_dialog";
import type * as Wire from "../../../../api/contracts";
import { type RotationStep, listRemarks, nothingNotice, stepItems } from "./rotate_frame";
import { type RotationChange, Form, prepare, type Draft } from "./rotate_form";
import { button, emojiTile, iconButton, skeleton } from "../../widgets";
import type { AppContext, Preset } from "../../context";
import { HttpError, state } from "../../../../scripts/state";
import "../../../styles/vault_rotate.css";
import { icon } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { markStale } from "../../data";
import { confirmAction } from "../../overlays";
import { plural, titleOf } from "../../words";
import { readSecrets, readValue, saveRotation } from "./rotate_api";
import { List } from "./rotate_list";
import { Done, reviewView } from "./rotate_review";
import { INIT_PATH, LOAD_PATH, PATH, VALIDATE_PATH, idOf, nameOf, wantedFrom } from "./rotate_words";
import { useLifetime } from "../../use_read";
import { shortcut, loadProblem, showInList } from "./tools_kit";
import { kindOf } from "./words";

// The stylesheet comes with the view, on its first use, the way its script does. The view waits for it, so it is never drawn bare.

const on = (value: unknown) => value === true || value === "on";
const sameSecret = (left: Wire.VaultRotateSecret, right: Wire.VaultRotateSecret) =>
  left.source === right.source &&
  left.login === right.login &&
  left.account === right.account &&
  left.secret === right.secret &&
  left.values.map(row => row.key).join("\n") === right.values.map(row => row.key).join("\n");

// Replace a secret, at the side like a sheet: choose the secret from a list that puts the overdue ones first, enter the new values, check what
// saving does, save. It is built on a dialog and only drawn as a sheet, because a sheet closes on any click beside it and this one can hold a
// key the provider shows once: with something typed it asks before it closes, and it stays open over a change of page.
// A preset by the command's parameter names narrows the list with the command's own matching; one that fits a single secret arrives on it.

export function open(context: AppContext, { preset }: { preset: Preset }) {
  if (preset.custom_path || preset.input_path) return context.tools.open(PATH, { plain: true, preset });
  const title = titleOf(state.nodes.get(PATH)!);
  return guardedDialog(
    title,
    "vault-rotate",
    "The new values you entered are not saved, and closing empties them. If the provider shows a new key only once, keep it somewhere first.",
    props => <Rotate {...props} context={context} preset={preset} title={title} />,
  );
}

function Rotate({
  context: { activity, tools },
  preset,
  title,
  guard,
  close,
  leave,
}: DialogActions & {
  context: AppContext;
  preset: Preset;
  title: string;
}) {
  const [wanted] = useState(() => wantedFrom(preset));
  const [narrowed, narrow] = useState(Object.values(wanted).some(items => items.length > 0));
  const [step, setStep] = useState<RotationStep>("choose");
  const [draft, setDraft] = useState<Draft>();
  const [change, setChange] = useState<RotationChange>();
  const [result, setResult] = useState<Wire.VaultRotated>();
  const [view, setView] = useState<Wire.VaultRotateView>();
  const [error, setError] = useState<Error>();
  const [trouble, say] = useState("");
  const [busy, setBusy] = useState(false);
  const [serial, reload] = useState(0);
  const copied = useRef(new Set<string>());
  const body = useRef<HTMLDivElement>(null);
  const signal = useLifetime();
  const trial = on(preset.dry_run);
  const filled = draft?.rows.filter(row => row.text).length ?? 0;
  const total = draft?.rows.length ?? 0;
  const secret = draft?.secret;
  const file = view?.files.find(item => item.source === secret?.source);
  const onCopied = (key: string) => copied.current.add(key);
  const goto = (next: RotationStep) => {
    say("");
    setStep(next);
  };
  const leaveFor = (path: string, given?: Preset) => leave(() => tools.open(path, { preset: given }));
  useGuard(guard, !!filled, busy);
  useLayoutEffect(() => {
    body.current!.scrollTop = 0;
  }, [step]);

  async function pick(next: Wire.VaultRotateSecret, today: string) {
    if (!secret || idOf(next) !== idOf(secret)) {
      if (
        secret &&
        filled &&
        !(await confirmAction({
          title: `Drop what you entered for ${nameOf(secret)}?`,
          body: "Its new values are not saved, and choosing another secret empties them.",
          confirm: "Drop them",
          tone: "danger",
        }))
      )
        return;
      copied.current.clear();
      setDraft({
        secret: next,
        rows: next.values.map(({ key, json }) => ({ key, json, text: "" })),
        date: today,
        every: next.every ? String(next.every) : "",
        badInput: false,
      });
      setChange(undefined);
    }
    goto("values");
  }

  useEffect(() => {
    const controller = new AbortController();
    readSecrets(serial === 0 && narrowed ? wanted : {}, controller.signal).then(
      data => {
        if (controller.signal.aborted) return;
        setView(data);
        if (!serial && data.matched?.length === 1 && !on(preset.interactive)) void pick(data.secrets[data.matched[0]], data.today);
      },
      (err: Error) => {
        if (!controller.signal.aborted) setError(err);
      },
    );
    return () => controller.abort();
  }, [serial]);

  async function moved(abort: AbortSignal) {
    if (!secret) return false;
    markStale();
    const next = await readSecrets({}, abort);
    abort.throwIfAborted();
    setView(next);
    const twins = next.secrets.filter(other => sameSecret(other, secret));
    if (twins.length === 1) {
      setDraft(previous => (previous && idOf(previous.secret) === idOf(secret) ? { ...previous, secret: twins[0] } : previous));
      return true;
    }
    setDraft(undefined);
    setChange(undefined);
    narrow(false);
    goto("choose");
    say(
      `The vault file changed, so nothing was saved. ${nameOf(secret)} is no longer where it was, or can no longer be told from another. Choose it again.`,
    );
    return false;
  }

  async function readPresent(key: string, abort: AbortSignal) {
    if (!secret || !file) throw new Error("Choose a secret first.");
    try {
      return await readValue(secret, file.version, key, abort);
    } catch (err) {
      if (!(err instanceof HttpError) || (err.status !== 409 && err.status !== 404)) throw err;
      throw new Error(
        (await moved(abort))
          ? "The vault file changed after this view read it. It has been read again. Try once more."
          : "The vault file changed, and that secret is no longer where it was.",
      );
    }
  }

  function check() {
    if (!draft || !view) return;
    const value = prepare(draft, view.today);
    if ("error" in value) {
      say(value.error);
      body.current?.querySelector<HTMLElement>("#" + value.id)?.focus();
      return;
    }
    setChange(value);
    goto("check");
  }

  async function save(dry: boolean) {
    if (!secret || !file || !change || !draft || busy) return;
    setBusy(true);
    say("");
    try {
      const saved = await saveRotation({
        source: secret.source,
        version: file.version,
        index: secret.index,
        secret_index: secret.secret_index,
        values: change.values,
        date: change.date,
        ...(change.everyChanged && { every: change.every || null }),
        dry_run: dry,
      });
      setResult(saved);
      if (saved.status !== "validated") {
        markStale();
        setDraft({ ...draft, rows: [] });
        setChange(undefined);
      }
      goto("done");
    } catch (err) {
      if (err instanceof HttpError && [409, 404].includes(err.status)) {
        try {
          if (await moved(signal())) {
            goto("check");
            say(
              "The vault file changed after this view read it, so nothing was saved. It has been read again and this secret is still there. Check once more, then save.",
            );
          }
        } catch (failure) {
          say(failure instanceof Error ? failure.message : String(failure));
        }
      } else say(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const ask = agentButton(activity, {
    ...PLACES.vault,
    title,
    commands: [PATH],
    about:
      "Replaces values of one secret in a vault file with new ones the person enters, and records the day it was replaced and how often it should be.",
    ideas: ["Which of my secrets should I replace first, and why?"],
  });
  // The command's own form starts from the secret that is chosen here, by its names. Nothing typed here goes along.
  const options = button({
    label: "All options",
    glyph: "sliders",
    tone: "ghost",
    title: "The command's own form, with every option it has",
    onclick: () =>
      tools.open(PATH, {
        plain: true,
        preset: secret ? { ...preset, login_name: secret.login, secret_name: secret.secret, secrets_source: kindOf(secret.source) } : preset,
      }),
  });

  const retry = () => {
    setError(undefined);
    setView(undefined);
    reload(n => n + 1);
  };
  const onCheck = () => leaveFor(VALIDATE_PATH);
  const fitting = narrowed && view?.matched ? view.matched.map(i => view.secrets[i]) : null;
  const showLogin = () => leave(() => showInList(secret ? { key: secret.source + "\n" + secret.index } : {}));
  const more = secret ? view?.secrets.filter(other => ["due", "soon"].includes(other.state) && idOf(other) !== idOf(secret)).length : 0;
  const tally = filled === total ? `All ${total} values will change` : `${filled} of ${total} values will change`;
  const replacing =
    change?.replaced.length === 1 && change.replaced[0].key.length <= 24 ? change.replaced[0].key : plural(change?.replaced.length ?? 0, "value");
  const done = result && result.status !== "validated";
  return (
    <>
      {iconButton("close", "Close", () => leave(), { className: "icon-btn sheet-close", disabled: busy })}
      <div className="sheet-body" ref={body} inert={busy} onKeyDown={shortcut(() => (step === "values" ? check() : step === "check" && save(trial)))}>
        <header className="tool-head">
          {emojiTile(state.nodes.get(PATH)!.icon || "🔁", PATH, 56)}
          <div>
            <span className="overline">Vault</span>
            <h1>{title}</h1>
            <p>Put a newly issued key or password in place of the old one, and record the day it was replaced.</p>
          </div>
        </header>

        <ol className="vault-rotate-steps">{stepItems(step, { choose: () => goto("choose"), values: () => goto("values") })}</ol>
        <div className="vault-rotate-content">
          {error ? (
            loadProblem(error, { retry, tools, path: PATH })
          ) : !view ? (
            skeleton(5, "row")
          ) : step === "choose" ? (
            !view.secrets.length ? (
              nothingNotice(view.files, { onCreate: () => leaveFor(INIT_PATH), onVault: showLogin, onCheck })
            ) : (
              <List
                onPick={item => pick(item, view.today)}
                secrets={fitting?.length ? fitting : view.secrets}
                several={new Set(view.secrets.map(item => item.source)).size > 1}
                soonDays={view.soon_days}
                remarks={listRemarks({ files: view.files, fitting, wanted, onEvery: () => narrow(false), onCheck })}
              />
            )
          ) : (
            draft &&
            secret &&
            file &&
            (step === "values" ? (
              <Form
                draft={draft}
                update={next => {
                  setDraft(next);
                  say("");
                }}
                today={view.today}
                marked={wanted.key}
                readPresent={readPresent}
                onCopied={onCopied}
                onShowLogin={showLogin}
              />
            ) : step === "check" && change ? (
              reviewView({ secret, change, path: file.path, today: view.today, trial, readPresent, onCopied })
            ) : (
              result && (
                <Done
                  secret={secret}
                  result={result}
                  today={view.today}
                  copied={[...copied.current]}
                  onLoad={() => leaveFor(LOAD_PATH, { login_name: secret.login, secret_name: secret.secret, secrets_source: kindOf(secret.source) })}
                />
              )
            ))
          )}
        </div>
      </div>
      {trouble && (
        <p className="vault-rotate-trouble" role="alert">
          {icon("alert", 16)}
          <span>{trouble}</span>
        </p>
      )}
      <div className="sheet-foot" inert={busy}>
        {ask}
        {step === "values" && filled > 0 && total > 1 && <span className="vault-rotate-tally">{tally}</span>}
        <span className="spacer" />
        {step === "choose" || step === "values" ? (
          <>
            {options}
            {button({ label: step === "choose" ? "Close" : "Cancel", onclick: () => leave() })}
            {step === "values" &&
              total > 0 &&
              button({ label: "Check the change", glyph: "arrow", tone: "primary", disabled: !filled, onclick: check })}
          </>
        ) : step === "done" && done ? (
          <>
            {button({
              label: more ? `Replace another · ${more} more due` : "Replace another",
              glyph: "refresh",
              onclick: () => {
                setDraft(undefined);
                setResult(undefined);
                narrow(false);
                goto("choose");
                retry();
              },
            })}
            {button({ label: "Done", autoFocus: true, tone: "primary", onclick: () => close() })}
          </>
        ) : (
          <>
            {button({ label: step === "check" ? "Back" : "Back to the values", glyph: "back", onclick: () => goto("values") })}
            {button({
              label: step === "done" ? "Save it for real" : trial ? "Run the trial" : "Replace " + replacing,
              glyph: "check",
              tone: "primary",
              title: "Ctrl or ⌘ with Enter does this too",
              className: busy ? "vault-tools-busy" : "",
              onclick: () => save(step === "check" && trial),
            })}
          </>
        )}
      </div>
    </>
  );
}
