import { useState, useEffect, useRef, useCallback } from "react";
import { useLookup, useRead } from "../../use_read";
import { Segments } from "../../controls";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import {
  type LockerMode,
  compressionPicker,
  crossHint,
  lockMarks,
  madeFor,
  METHOD_WORDS,
  replaceSwitch,
  resultLine,
  PasswordFields,
} from "./locker_parts";
import { agentButton } from "../../agent_ask";
import { confirmAction, showSheet } from "../../overlays";
import { button, notice, skeleton } from "../../widgets";
import { KeyList, OWN_KEY } from "./locker_keys";
import { useLockerRun } from "./locker_run";
import { lookAt, readLocker } from "./tools_api";
import { fileCard, part, PathBox, shownPath, statusLine, toolHead } from "./tools_kit";
import { LOOK_PROBLEMS } from "./tools_words";

export interface LockerView {
  mode: LockerMode;
  typed: string;
  method: "password" | "key";
  recipient: string;
  compression: string;
  output: string;
  overwrite: boolean;
  look: Wire.LookView | null;
}

const PATHS = { encrypt: "devops data encrypt", decrypt: "devops data decrypt" };
const LEDES = {
  encrypt: "Lock a file or a whole folder with GPG, so that only the right password or key opens it.",
  decrypt: "Open a file that was locked with GPG. A folder that was packed before it was locked comes out as a folder.",
};
const MODES = [
  ["encrypt", "Encrypt"],
  ["decrypt", "Decrypt"],
] as const;
const METHODS = [
  ["password", "With a password"],
  ["key", "With a key"],
] as const;
const FILE_TITLES = { encrypt: "File or folder", decrypt: "Encrypted file" };
const LOCK_TITLES = { encrypt: "How to lock it", decrypt: "How it was locked" };

// Encrypt and decrypt share this sheet, since they are the two halves of one job: each card opens it on its own half, and a picked file that
// belongs to the other half offers the switch. The file is looked at as soon as it is picked, the lock is chosen (a password, or a key from
// the ones GPG holds here), the result's name and place are shown, then it runs. `preset` holds the command's values; a password is never
// taken from it, and a password kept in a file or a variable is left to the command's own form.
export async function openLocker(context: AppContext, startMode: LockerMode, { preset }: { preset: Preset }) {
  const { tools } = context;
  if (preset.password_file || preset.password_env) return tools.open(PATHS[startMode], { preset, plain: true });

  const label = startMode === "encrypt" ? "Encrypt a file or folder" : "Decrypt a file";
  return showSheet({ label, wide: true }, close => <Locker context={context} preset={preset} close={close} initial={startMode} />);
}

function Locker({
  context: { activity, tools },
  preset,
  close,
  initial,
}: {
  context: AppContext;
  preset: Preset;
  close(): void;
  initial: LockerMode;
}) {
  const { data: locker, error: problem } = useRead(readLocker);
  const [mode, switchMode] = useState(initial);
  const [method, switchMethod] = useState<LockerView["method"]>(["asymmetric", "a"].includes(preset.encryption) ? "key" : "password");
  const [typed, setPath] = useState(preset.path ?? "");
  const [path, inspect] = useState(typed);
  const [output, setOutput] = useState(preset.output ?? "");
  const [target, inspectTarget] = useState(output);
  const [picked, pick] = useState<string>();
  const [overwrite, replace] = useState(preset.overwrite === "on");
  const [pack, setPack] = useState<string>();
  const compression = pack ?? (locker?.compressions.includes(preset.compression) ? preset.compression : (locker?.compressions[0] ?? ""));
  const wanted = locker?.keys.find(key => [key.fingerprint, key.id, key.email].includes(preset.recipient));
  const recipient = picked ?? wanted?.fingerprint ?? OWN_KEY;
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const followed = useRef("");
  const source = locker?.gpg && path.trim() ? path : "";
  const { data, error, refresh, loading } = useLookup(
    source,
    useCallback(
      (text: string, signal: AbortSignal) => lookAt({ mode, path: text, output: target, compression }, signal),
      [mode, target, compression],
    ),
    0,
  );
  const [last, setLast] = useState<Wire.LookView>();
  const look = data ?? (loading ? last : null) ?? null;
  const naming = look && (!look.problem || look.problem === "exists" || look.problem === "overlap");
  const view = { mode, typed, method, recipient, compression, output, overwrite, look };
  const operation = useLockerRun({
    activity,
    close,
    view,
    refresh,
    tokens: PATHS[mode].split(" "),
    startOver: () => {
      setPath("");
      inspect("");
      operation.reset();
    },
    clearPassword: () => {
      setPassword("");
      setAgain("");
    },
    retryPassword: () => input.current?.select(),
  });
  useEffect(() => {
    if (!data) return;
    setLast(data);
    const told = data.encrypted.method;
    if (mode === "decrypt" && (told === "password" || told === "key") && followed.current !== data.source.path) switchMethod(told);
    followed.current = data.source.path;
  }, [data, mode]);
  function setMode(next: LockerMode) {
    followed.current = "";
    switchMode(next);
    replace(false);
    setOutput("");
    inspectTarget("");
    operation.reset();
  }
  function blocker() {
    if (!look) return typed.trim() ? "" : "Choose a file first.";
    if (look.problem && look.problem !== "exists") return LOOK_PROBLEMS[look.problem];
    if (look.problem === "exists" && !overwrite) return "Something is already at the place for the result.";
    if (method === "password") {
      if (!password) return "Type a password.";
      return mode === "encrypt" && password !== again ? "Type the same password twice." : "";
    }
    if (mode === "encrypt") {
      const usable = locker?.keys.some(key => key.fingerprint === (recipient || locker.own) && key.state === "usable");
      return usable ? "" : "Choose a key GPG can encrypt for.";
    }
    return look.encrypted.method === "key" && !look.encrypted.have_key ? "The key this file was made for is not on this machine." : "";
  }
  const sniffed = look?.encrypted.method;
  const other = mode === "decrypt" && (sniffed === "password" || sniffed === "key") && sniffed !== method;
  const [tone, words] = mode === "decrypt" && look && locker ? madeFor(look, locker) : (["", ""] as const);
  const waiting = blocker();
  const disabled = !data || !locker || !!waiting || operation.busy || loading || typed !== path || target !== output;
  async function run() {
    if (!look || disabled) return;
    if (
      look.problem === "exists" &&
      !(await confirmAction({
        title: "Replace what is there?",
        body: `What is at ${shownPath(look.output)} now is removed, with everything in it, and the result takes its place. This cannot be undone.`,
        confirm: "Replace it",
        tone: "danger",
      }))
    )
      return;
    await operation.run(password);
  }
  const file = (
    <section className="sec-tool-part">
      <h2>{FILE_TITLES[mode]}</h2>
      <PathBox
        label="File or folder"
        placeholder="Type a path, or pick from the list"
        value={typed}
        purpose="locker"
        roomy
        onInput={text => {
          setPath(text);
          operation.reset();
        }}
        onChange={inspect}
      />
      {error
        ? statusLine("bad", error.message)
        : look?.problem && look.problem !== "exists" && !naming && statusLine("bad", LOOK_PROBLEMS[look.problem])}
      <div className="sec-tool-holder">
        {look && look.source.kind !== "missing" && (
          <>
            {fileCard(look.source, lockMarks(look, mode))}
            {crossHint(look, mode, setMode)}
          </>
        )}
      </div>
    </section>
  );
  const lock = (
    <section className="sec-tool-part">
      <h2>{LOCK_TITLES[mode]}</h2>
      <Segments
        options={METHODS}
        chosen={method}
        onPick={value => {
          switchMethod(value);
          operation.reset();
        }}
      />
      <p className="sec-tool-hint">{METHOD_WORDS[mode][method]}</p>
      {method === "password" ? (
        <PasswordFields
          password={password}
          again={again}
          input={input}
          mode={mode}
          setPassword={value => {
            setPassword(value);
            operation.reset();
          }}
          setAgain={value => {
            setAgain(value);
            operation.reset();
          }}
        />
      ) : (
        locker &&
        mode === "encrypt" && (
          <div className="sec-tool-holder">
            <KeyList
              locker={locker}
              picked={recipient}
              onPick={value => {
                pick(value);
                operation.reset();
              }}
            />
          </div>
        )
      )}
      {statusLine(
        other ? "warn" : tone,
        other ? `This file looks like it was locked ${sniffed === "key" ? "for a key" : "with a password"}.` : method === "key" ? words : "",
      )}
    </section>
  );
  const result = (
    <div className="sec-tool-holder">
      {look && naming && locker ? (
        <>
          {resultLine(look, mode)}
          {mode === "encrypt" &&
            look.source.kind === "folder" &&
            compressionPicker({
              choices: locker.compressions,
              value: compression,
              onPick: value => {
                setPack(value);
                operation.reset();
              },
            })}
          {look.problem === "exists" &&
            replaceSwitch({
              on: overwrite,
              onToggle: () => {
                replace(!overwrite);
                operation.reset();
              },
            })}
          {look.problem === "overlap" && <p className="sec-tool-hint bad">{LOOK_PROBLEMS.overlap}</p>}
          <label className="field">
            <span className="field-label">
              <span>Save the result somewhere else</span>
            </span>
            <PathBox
              label="Save the result as"
              placeholder={shownPath(look.default_output)}
              value={output}
              fresh
              purpose="locker-result"
              onInput={value => {
                setOutput(value);
                operation.reset();
              }}
              onChange={inspectTarget}
            />
            <span className="field-hint">Leave this empty for the place named above.</span>
          </label>
        </>
      ) : (
        <p className="sec-tool-hint">Choose a file to see what comes out and where.</p>
      )}
    </div>
  );
  return (
    <>
      <div className="sheet-body">
        {toolHead(PATHS[mode], LEDES[mode])}
        <div className="sec-tool">
          {problem ? (
            notice({ glyph: "alert", tone: "bad", title: "What GPG has here didn't load", body: problem.message })
          ) : !locker ? (
            skeleton(4, "row")
          ) : !locker.gpg ? (
            notice({
              glyph: "lock",
              title: "GPG is not installed",
              body: "Encrypting and decrypting are done by GPG, and this machine does not have it. Install it, then open this again.",
              action: (
                <a className="btn primary" href="#/apps">
                  Find GPG under Apps
                </a>
              ),
            })
          ) : (
            <div className="sec-tool" inert={operation.busy}>
              <div className="sec-lock-mode">
                <Segments options={MODES} chosen={mode} onPick={setMode} />
                <span className="sec-lock-gpg">GPG {locker.version} is on this machine</span>
              </div>
              {file}
              {lock}
              {part("What comes out", result)}
            </div>
          )}
          {operation.progress}
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(activity, { commands: [PATHS[mode]] })}
        {button({
          label: "Every option",
          glyph: "sliders",
          tone: "ghost",
          title: "The command's own form, with everything it can do",
          onclick: () => {
            close();
            tools.open(PATHS[mode], { preset: typed.trim() ? { path: typed } : {}, plain: true });
          },
        })}
        <span className="sec-tool-wait">{!operation.busy && waiting}</span>
        {button({ label: mode === "encrypt" ? "Encrypt" : "Decrypt", glyph: "lock", tone: "primary", onclick: run, disabled })}
      </div>
    </>
  );
}
