import { useEffect, useState, useRef } from "react";
import { Segments } from "../../controls";
import { noteRecentPath } from "../../path_picker/api";
import { useShareTask } from "./share/task";
import type * as Wire from "../../../../api/contracts";
import { shellQuote } from "../../../../scripts/dom";
import { PathPicker } from "../../path_picker/box";
import { button, copyChip, field, textBox } from "../../widgets";
import { typeWhenAsked } from "../dotfiles/kit";
import { cardHead } from "./kit";
import { useProposal, requestCard } from "./send_proposal";
import { Switch, pickOne } from "./share/access";
import { SHARES, qrButton, reasonIn, receiptOf, type Sent } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";
type Waiting = Extract<Sent, { status: "waiting" }>;

const SHARE = SHARES.send;
const CODE_LENGTH_FLOOR = 6;
// What the command asks when it encrypts with a password, as the console shows it.
const PASSWORD_PROMPT = "Enter symmetric GPG encryption password:";
const ENDINGS = ["completed", "failed", "timed_out"];
const PROGRAMS = [
  ["croc", "croc", "Fast, picks up again after a break, and can zip a folder. The other side needs croc or StackOps."],
  ["wormhole", "Magic Wormhole", "Runs through uv, with nothing to install here. The other side needs Magic Wormhole."],
];

const WAYS = [
  ["code", "Show a code", "This page shows a code. Whoever is at the other machine types it there."],
  [
    "propose",
    "Send to my agent",
    "This page shows a QR code that tells your agent what is coming and how to get it. Photograph it and send the picture.",
  ],
];

// What the other machine runs to take it, most convenient first.
function receiveCommands({ backend, code, relay }: Waiting) {
  if (backend === "wormhole")
    return [
      ["With StackOps", `devops network receive --backend wormhole ${shellQuote(code)}`],
      ["With Magic Wormhole", `uvx --from magic-wormhole wormhole receive ${shellQuote(code)}`],
    ];
  return [
    ["With StackOps", relay ? `devops network receive -- --relay ${relay} ${shellQuote(code)}` : `devops network receive ${shellQuote(code)}`],
    ["With croc on Linux or macOS", `CROC_SECRET=${shellQuote(code)} croc${relay ? ` --relay ${relay}` : ""} --yes`],
    ["With croc on Windows", `croc${relay ? ` --relay ${relay}` : ""} --yes ${code}`],
  ];
}

function Form({ context, overview: { tools }, preset, reload }: ShareContext) {
  const { outcome, busy, start, launch, setProgress, finish, close } = useShareTask(context.activity, reload);
  const [what, setWhat] = useState<"path" | "text">("path");
  const [program, setProgram] = useState("croc");
  const [way, setWay] = useState("code");
  const [path, setPath] = useState<Wire.PathMeasure | null>(null);
  const [text, setText] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [zip, setZip] = useState(false);
  const [lock, setLock] = useState(false);
  const surface = useRef<HTMLDivElement>(null);
  const proposal = useProposal(tools, preset.github_key);
  useEffect(() => {
    if (preset.text) {
      setWhat("text");
      setText(preset.text);
    }
    if (preset.path) setWhat("path");
    if (preset.propose || preset.github_key) setWay("propose");
  }, [preset]);
  const found = what === "path" ? path : null;
  const asked = what === "path" && way === "propose";
  const canZip = program === "croc" && found?.kind === "folder";
  const typed = code.trim();
  const locked = !asked && !!found && lock;
  const installs = !tools.croc && (asked || program === "croc");
  const problem = [
    !found && what === "path" && "Choose what to send.",
    what === "text" && !text && "Type the text to send.",
    asked && proposal.problem(),
    !asked && typed && program === "croc" && typed.length < CODE_LENGTH_FLOOR && `A code for croc has at least ${CODE_LENGTH_FLOOR} characters.`,
    locked && !password && "Type the password to encrypt with.",
  ].find(Boolean);
  const label = asked ? `${installs ? "Install croc and make" : "Make"} the QR code` : installs ? "Install croc and send" : "Send";

  async function send(signal: AbortSignal) {
    if (problem) return;
    const name = found ? found.name : "the text";
    const run = await launch(
      `Getting ${name} ready to send`,
      installs ? "Installing croc first" : asked || locked ? "Encrypting it" : "Reaching the relay",
      {
        title: `Send ${name}`,
        emoji: SHARE.emoji,
        interactive: locked,
        arguments: asked
          ? [...SHARE.path.split(" "), found!.path, ...proposal.toArguments(), "--json", ...(installs ? ["--install-dep"] : [])]
          : [
              ...SHARE.path.split(" "),
              ...(found ? [found.path] : ["--text", text]),
              ...(canZip && zip ? ["--zip"] : []),
              ...(typed ? ["--code", typed] : []),
              ...(program === "wormhole" ? ["--backend", "wormhole"] : []),
              ...(locked ? ["--encryption", "symmetric"] : []),
              "--json",
              ...(installs ? ["--install-dep"] : []),
            ],
      },
    );
    // The password is typed into the command's own prompt, which reads with the echo off, so it is in no task's arguments.
    const handed = locked ? await typeWhenAsked(run.task, PASSWORD_PROMPT, password, signal) : "typed";
    if (handed === "aborted") return;
    if (handed !== "typed" && handed !== "ended") run.stop();
    const waiting = await receiptOf<Sent>(run, answer => answer.status === "waiting" || ENDINGS.includes(answer.status), signal);

    if (waiting?.status === "waiting") {
      if (found) noteRecentPath("send", found.path);
      if (asked) proposal.remember();
      const decrypt = locked ? (/Receiver decrypts with: (.+)$/m.exec(run.text())?.[1] ?? "").trim() : "";
      setProgress({
        run,
        title: `Waiting for ${asked ? "your agent" : "the other machine"} to take ${name}`,
        note: asked
          ? "It is encrypted and ready. Keep this going until your agent has it."
          : "It starts as soon as the code is used there. The console shows how far it is.",
        extra:
          asked && waiting.story ? (
            requestCard(waiting.story)
          ) : (
            <section className="network-card">
              {cardHead("On the other machine")}
              <div className="share-code">
                <span>The code</span>
                {copyChip(waiting.code)}
              </div>
              {receiveCommands(waiting).map(([label, command]) => (
                <div className="share-code" key={label}>
                  <span>{label}</span>
                  {copyChip(command)}
                  {qrButton(command, "Show this command as a QR code")}
                </div>
              ))}
              {decrypt && (
                <div className="share-code">
                  <span>Then, to open it with the password</span>
                  {copyChip(decrypt)}
                </div>
              )}
            </section>
          ),
      });
    }
    const [end, last] = await Promise.all([run.ended, receiptOf<Sent>(run, answer => ENDINGS.includes(answer.status), signal)]);
    const consoleButton = button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run.show() });
    if (end.ok && last?.status === "completed")
      finish({
        tone: "good",
        title: `${found ? found.name : "The text"} was sent`,
        body: asked ? "Your agent has it." : "The other machine has it.",
        actions: [consoleButton, close],
      });
    else {
      const why =
        handed === "unsafe"
          ? "The password prompt could not hide what is typed, so the password was not handed over."
          : handed === "unseen"
            ? "The command never asked for the password."
            : end.stopped
              ? ""
              : last?.status === "timed_out"
                ? "Nobody took it in time."
                : reasonIn(end.text) || "The command gave no reason.";
      finish({ tone: "bad", title: end.stopped ? "Sending was stopped" : "It was not sent", body: why, actions: [consoleButton, close] });
    }
  }

  return (
    <div className="network-stack" ref={surface}>
      {outcome}
      <div className="network-grid">
        <section className="network-card">
          {cardHead("What to send")}
          <Segments<"path" | "text">
            options={[
              ["path", "A file or a folder"],
              ["text", "Some text"],
            ]}
            chosen={what}
            onPick={setWhat}
          />
          <div className="network-stack" hidden={what !== "path"}>
            <PathPicker label="What to send" kind="any" purpose="send" value={preset.path} dropSurface={surface} onChange={setPath} />
          </div>
          {what === "text" && (
            <>
              <textarea
                className="text-input share-text"
                placeholder="Type or paste the text to send"
                aria-label="Text to send"
                spellCheck={false}
                value={text}
                onChange={e => setText(e.target.value)}
              />
              <p className="field-hint">
                The text is part of the task's command, so it shows in this app's Activity panel until that task is cleared.
              </p>
            </>
          )}
        </section>
        <div className="network-stack">
          {what === "path" && (
            <section className="network-card">
              {cardHead("Who takes it")}
              {pickOne(WAYS, { value: way, onPick: setWay })}
              {asked && proposal.controls}
            </section>
          )}
          {!asked && (
            <section className="network-card">
              {cardHead("How it travels")}
              {pickOne(PROGRAMS, {
                value: program,
                blocked: tools.uvx ? {} : { wormhole: "Magic Wormhole runs through uv, which was not found." },
                onPick: setProgram,
              })}
              {field(
                "Code",
                textBox(code, { placeholder: "Made up for you", onChange: e => setCode(e.target.value) }),
                "Both sides use the same code. Leave it empty to have one made up.",
              )}
              {canZip && (
                <Switch
                  label="Zip the folder first"
                  hint="It travels as one file and is unpacked by whoever receives it."
                  value={zip}
                  onChange={setZip}
                />
              )}
              {what === "path" && (
                <Switch
                  label="Encrypt it with a password"
                  hint="It stays encrypted after it arrives, until the receiver opens it with the same password."
                  value={lock}
                  onChange={setLock}
                />
              )}
              {lock &&
                what === "path" &&
                textBox(password, {
                  type: "password",
                  placeholder: "The password to encrypt with",
                  "aria-label": "Encryption password",
                  autoComplete: "new-password",
                  onChange: e => setPassword(e.target.value),
                })}
            </section>
          )}
          <div className="share-go">
            <span className="share-problem">{!busy && problem}</span>
            {button({ label, glyph: "up", tone: "primary", disabled: busy || !!problem, onclick: () => start(send) })}
          </div>
        </div>
      </div>
    </div>
  );
}

export const { open, Page } = sharePart({
  share: SHARE,
  lede: "Hand a file, a folder or some text straight to another machine. The other machine uses a code this page shows, or your agent takes it from a QR code. The transfer is encrypted between the two.",
  kinds: ["send"],
  runningTitle: "Transfers waiting or under way",
  runningEmpty: "Nothing is being sent from this machine right now.",
  Form,
});
