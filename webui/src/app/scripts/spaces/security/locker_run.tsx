import { useState } from "react";
import { useLifetime } from "../../use_read";
import type * as Wire from "../../../../api/contracts";
import type { AppContext } from "../../context";
import type { LockerView } from "./locker";
import { toast } from "../../../../scripts/dom";
import { button } from "../../widgets";
import { lookAt, runWithPassword } from "./tools_api";
import { failureIn, fileCard } from "./tools_kit";
import { RunCard, RunHolder, outcomeCard, useWatched } from "./tools_run";
import { RUN_FAILURES } from "./tools_words";

const EMOJI = { encrypt: "🔐", decrypt: "🔓" };

// What the command is given for a run with a key. No password is among it, so it can stand in a task's command line.
function keyArguments(view: LockerView, look: Wire.LookView, tokens: string[], recipient: string) {
  const { mode } = view;
  return [
    ...tokens,
    look.source.path,
    "--encryption",
    "asymmetric",
    ...(mode === "encrypt" && recipient ? ["--recipient", recipient] : []),
    ...(mode === "encrypt" && look.source.kind === "folder" ? ["--compression", view.compression] : []),
    ...(view.output.trim() ? ["--output", look.output] : []),
    ...(view.overwrite ? ["--overwrite"] : []),
  ];
}

// Runs what the sheet has set up, one of three ways.
// With a password: the password goes to the server in the body of one request and from there to the command on its standard input. It is
// in no address, no command line and no log, and the boxes are emptied once it has worked.
// Encrypting for a key asks nothing, so it runs as a task this sheet watches.
// Decrypting with a key may make GPG ask for that key's own passphrase, which it does in a terminal: the sheet makes way for the Activity panel.

type Result = { name: string; success: Wire.PathMeasure } | { name: string; error: string; stopped?: boolean; show?: () => void };

export function useLockerRun({
  activity,
  close,
  view,
  refresh,
  startOver,
  tokens,
  clearPassword,
  retryPassword,
}: {
  activity: AppContext["activity"];
  close(): void;
  view: LockerView;
  refresh(): void;
  startOver(): void;
  tokens: string[];
  clearPassword(): void;
  retryPassword(): void;
}) {
  const signal = useLifetime();
  const watched = useWatched(activity);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>();
  const { mode, method, look, recipient } = view;
  const verb = mode === "encrypt" ? "Encrypt" : "Decrypt";

  async function run(password: string) {
    if (!look || busy || !watched.isOpen()) return;
    const name = look.source.name;
    const task = { title: verb + " " + name, emoji: EMOJI[mode] };
    setResult(undefined);
    setBusy(true);
    try {
      if (method === "key") {
        const args = keyArguments(view, look, tokens, recipient);
        if (mode === "decrypt") {
          close();
          await activity.start({ ...task, arguments: args, interactive: true, reveal: true });
          return;
        }
        const end = await watched.start({ ...task, arguments: args });
        if (!watched.isOpen()) return;
        if (!end.ok) {
          setResult({
            name,
            stopped: end.stopped,
            error: end.stopped ? "Nothing was put in place." : failureIn(end.text) || "It gave no reason.",
            show: end.show,
          });
          return;
        }
        const next = await lookAt({ mode: "encrypt", path: look.output, compression: view.compression, output: "" }, signal());
        setResult({ name, success: next.source });
      } else {
        const answer = await runWithPassword({
          mode,
          path: look.source.path,
          password,
          compression: view.compression,
          output: view.output,
          overwrite: view.overwrite,
        });
        const error =
          answer.failure === null ? "" : (answer.failure === "failed" ? answer.detail : RUN_FAILURES[answer.failure]) || "GPG gave no reason.";
        if (!watched.isOpen()) {
          toast(error ? `${name} was not ${mode}ed. ${error}` : `${name} is ${mode}ed.`, error ? "error" : "info");
          return;
        }
        if (error || !answer.result) {
          setResult({ name, error });
          if (answer.failure === "wrong_password") retryPassword();
          return;
        }
        clearPassword();
        setResult({ name, success: answer.result });
      }
      refresh();
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      if (watched.isOpen()) setResult({ name: look.source.name, error });
      else if (!signal().aborted || mode === "decrypt" || method === "password") toast(error, "error");
    } finally {
      setBusy(false);
    }
  }
  const note =
    mode === "encrypt" && look?.source.kind === "folder"
      ? "Packing the folder, then encrypting it"
      : method === "password"
        ? "This takes a moment for a large file"
        : "Encrypting for the chosen key";
  const title = verb + "ing " + look?.source.name;
  const kept =
    mode === "decrypt"
      ? "The encrypted file was left as it is."
      : method === "password"
        ? "The original was left as it is. Keep the password somewhere safe, since nothing can recover it."
        : "The original was left as it is.";
  const progress = busy ? (
    <RunHolder>
      {method === "key" ? (
        <RunCard title={title} note={note} onShow={close} onStop={watched.stop} />
      ) : (
        <div className="sec-run" role="status">
          <i className="ring" />
          <div className="sec-run-text">
            <strong>{title}</strong>
            <span className="sec-run-note">{note}</span>
          </div>
        </div>
      )}
    </RunHolder>
  ) : (
    result && (
      <RunHolder key="result">
        {"success" in result
          ? outcomeCard({
              tone: "good",
              title: `${result.name} is ${mode}ed`,
              body: kept,
              extra: fileCard(result.success),
              actions: [
                button({ label: verb + " another", small: true, onclick: startOver }),
                button({ label: "Done", small: true, tone: "primary", onclick: close }),
              ],
            })
          : outcomeCard({
              tone: "bad",
              title: result.stopped ? "It was stopped" : `${result.name} was not ${mode}ed`,
              body: result.error,
              actions: [
                result.show &&
                  button({
                    label: "Show the console",
                    glyph: "terminal",
                    small: true,
                    tone: "ghost",
                    onclick: () => {
                      close();
                      result.show?.();
                    },
                  }),
              ],
            })}
      </RunHolder>
    )
  );
  return { busy, progress, run, reset: () => setResult(undefined) };
}
