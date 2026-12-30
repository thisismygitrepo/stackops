import type { LoadStart } from "./load_words";
import type * as Wire from "../../../../api/contracts";
import { tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { Segments } from "../../controls";
import { Box } from "./pair_rows";
import { plural } from "../../words";

const FOLDER_SHOWN = 34;

// What the ticked secrets are handed to: the person's own shell, to type in, or one program that runs and ends. The command takes either the
// same way, as the thing it starts with the variables set. `start` and `command` are what a caller asked for; `onChange` hears of every
// change and `onEnter` of Enter in the program's box.
export function Start({
  terminal,
  mode,
  command,
  count,
  setMode,
  setCommand,
  onEnter,
}: {
  terminal: Wire.LoadTerminalView;
  mode: LoadStart;
  command: string;
  count: number;
  setMode(mode: LoadStart): void;
  setCommand(command: string): void;
  onEnter(): void;
}) {
  const shellName = () =>
    terminal.shell
      .split(/[\\/]/)
      .at(-1)!
      .replace(/\.exe$/i, "");
  // The folder the run starts in, the one chosen at the top of the app: its end when the whole path is long, the whole of it on hover.
  function folder() {
    const whole = tildify(terminal.folder, state.boot.home);
    return (
      <span className="vault-load-folder" title={whole}>
        {whole.length > FOLDER_SHOWN ? `…/${whole.split("/").slice(-2).join("/")}` : whole}
      </span>
    );
  }

  const set = count > 0 ? `with ${plural(count, "variable")} set` : "with the variables of what you tick";
  return (
    <section className="vault-load-start" aria-label="What to start" data-start={mode}>
      <h2>Start</h2>
      <div className="vault-load-start-choice">
        {terminal.shell ? (
          <Segments<LoadStart>
            options={[
              ["shell", `A terminal · ${shellName()}`],
              ["program", "One program"],
            ]}
            chosen={mode}
            onPick={setMode}
          />
        ) : (
          <p className="vault-load-start-none">
            This machine names no shell to open, so a terminal cannot be started from here. One program can still be run with the secrets:
          </p>
        )}
      </div>
      {mode === "program" && (
        <Box
          autoFocus
          className="text-input vault-load-program"
          value={command}
          placeholder="The program and what it is given, such as aws s3 ls"
          aria-label="The program to run with the secrets"
          onChange={e => setCommand(e.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing && !event.metaKey && !event.ctrlKey) onEnter();
          }}
        />
      )}
      <p className="vault-load-start-words">
        {mode === "shell" ? (
          <>
            Opens {shellName()} in the Activity panel, in {folder()}, {set}. Whatever you run there can read them, and they are gone when it closes.
          </>
        ) : (
          <>
            Runs it in {folder()} {set}, and shows what it prints in the Activity panel. The line is run as typed, without a shell: no pipes, no
            $NAME.
          </>
        )}
      </p>
    </section>
  );
}
