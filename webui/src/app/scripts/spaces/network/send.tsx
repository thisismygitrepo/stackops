import { useEffect, useState, useRef } from "react";
import { Segments } from "../../controls";
import { noteRecentPath } from "../../path_picker/api";
import type * as Wire from "../../../../api/contracts";
import { PathPicker } from "../../path_picker/box";
import { button, field, textBox } from "../../widgets";
import { typeWhenAsked } from "../dotfiles/kit";
import { choiceCards } from "./kit";
import { useProposal } from "./send_proposal";
import { Switch, pickOne } from "./share/access";
import { goRow, moreStep, shareForm, step } from "./share/form";
import { SHARES, confirmInstall, reasonIn, receiptOf, type Sent } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";
import { commandCard, proposalCard } from "./share/transfer_cards";
import { useTransferInput } from "./share/transfer_input";

const SHARE = SHARES.send;
const CODE_LENGTH_FLOOR = 6;
// What the command asks when it encrypts with a password, as the console shows it.
const PASSWORD_PROMPT = "Enter symmetric GPG encryption password:";
const ENDINGS = ["completed", "failed", "timed_out"];
const PROGRAM_NAMES: Record<string, string> = { croc: "croc", wormhole: "Magic Wormhole" };
const PROGRAMS = [
  ["croc", "croc", "Fast, picks up again after a break, and can zip a folder."],
  ["wormhole", "Magic Wormhole", "Runs through uv, with nothing to install on this machine."],
];
const WAYS = [
  ["code", "Send with a code", "Give the receiver a code or a command."],
  ["accept", "Use their QR code", "Scan the request from Receive files."],
  ["propose", "Propose with QR code", "Create an encrypted transfer for a device or agent."],
];

function Form({ overview: { tools }, preset, task }: ShareContext) {
  const { busy, start, launch, setProgress, finish, close } = task;
  const [what, setWhat] = useState<"path" | "text">("path");
  // croc is what the command uses unless told otherwise. Where it is missing and Magic Wormhole can run, that sends without installing anything.
  const [program, setProgram] = useState(tools.croc || !tools.uvx ? "croc" : "wormhole");
  const [way, setWay] = useState("code");
  const [path, setPath] = useState<Wire.PathMeasure | null>(null);
  const [text, setText] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [zip, setZip] = useState(false);
  const [lock, setLock] = useState(false);
  const surface = useRef<HTMLDivElement>(null);
  const proposal = useProposal(tools, preset.github_key);
  const input = useTransferInput("send", busy);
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
  const accepting = what === "path" && way === "accept";
  const direct = !asked && !accepting;
  const request = accepting ? input.transfer : undefined;
  const canZip = program === "croc" && found?.kind === "folder";
  const typed = code.trim();
  const locked = direct && !!found && lock;
  const secret = request?.lock?.kind === "password" ? request.lock.password : locked ? password : "";
  const installs = !tools.croc && (!direct || program === "croc");
  const blocked: Record<string, string | undefined> = tools.uvx ? {} : { wormhole: "Magic Wormhole runs through uv, which was not found on this machine." };
  const problem = [
    !found && what === "path" && "Choose what to send.",
    what === "text" && !text && "Type the text to send.",
    asked && proposal.problem(),
    accepting && input.problem,
    accepting && !tools.gpg && "Sending to this receiver needs GnuPG, which is not installed on this machine.",
    direct && blocked[program],
    direct && typed && program === "croc" && typed.length < CODE_LENGTH_FLOOR && `A code for croc has at least ${CODE_LENGTH_FLOOR} characters.`,
    locked && !tools.gpg && "Protecting it with a password needs GnuPG, which is not installed on this machine.",
    locked && !password && "Type the password to protect it with.",
  ].find(Boolean);
  const action = asked ? "create QR code" : accepting ? "encrypt and send" : "send";
  const label = installs ? `Install croc and ${action}` : action.replace(/^./, first => first.toUpperCase());

  async function send(signal: AbortSignal) {
    if (problem) return;
    const name = found ? found.name : "the text";
    const args = [...SHARE.path.split(" "), ...(found ? [found.path] : ["--text", text])];
    if (asked) args.push(...proposal.toArguments());
    else if (accepting) {
      if (!request?.lock || request.lock.kind === "private") return;
      args.push("--code", request.code);
      switch (request.lock.kind) {
        case "password":
          args.push("--encryption", "symmetric");
          break;
        case "recipient":
          args.push("--encryption", "asymmetric", "--recipient", request.lock.fingerprint);
          break;
        case "public":
          args.push("--public-key", request.lock.key);
          break;
      }
    } else {
      if (canZip && zip) args.push("--zip");
      if (typed) args.push("--code", typed);
      if (program === "wormhole") args.push("--backend", "wormhole");
      if (locked) args.push("--encryption", "symmetric");
    }
    args.push("--json");
    if (installs) args.push("--install-dep");
    const run = await launch(
      `Getting ${name} ready to send`,
      installs ? "Installing croc first" : !direct || locked ? "Encrypting it" : "Reaching the relay",
      {
        title: `Send ${name}`,
        emoji: SHARE.emoji,
        interactive: !!secret,
        arguments: args,
      },
    );
    // The password is typed into the command's own prompt, which reads with the echo off, so it is in no task's arguments.
    const handed = secret ? await typeWhenAsked(run.task, PASSWORD_PROMPT, secret, signal) : "typed";
    if (handed === "aborted") return;
    if (handed !== "typed" && handed !== "ended") run.stop();
    const waiting = await receiptOf<Sent>(run, answer => answer.status === "waiting" || ENDINGS.includes(answer.status), signal);

    if (waiting?.status === "waiting") {
      if (found) noteRecentPath("send", found.path);
      if (asked) proposal.remember();
      const decrypt = locked ? (/Receiver decrypts with: (.+)$/m.exec(run.text())?.[1] ?? "").trim() : "";
      setProgress({
        run,
        title: accepting ? `Sending ${name} to the receiver` : `Waiting for the receiver to take ${name}`,
        note: accepting ? "Connecting with the code from the receiver’s request." : "Keep this page open until the transfer finishes.",
        extra: accepting ? null : waiting.story ? proposalCard({ story: waiting.story }) : commandCard(waiting, decrypt),
      });
    }
    const [end, last] = await Promise.all([run.ended, receiptOf<Sent>(run, answer => ENDINGS.includes(answer.status), signal)]);
    const consoleButton = button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run.show() });
    if (end.ok && last?.status === "completed") {
      if (accepting) input.update("", false);
      finish({
        tone: "good",
        title: `${found ? found.name : "The text"} was sent`,
        body: "The other machine has it.",
        actions: [consoleButton, close],
      });
    } else {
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

  return shareForm(
    surface,
    step(
      "What to send",
      <Segments<"path" | "text">
        options={[
          ["path", "A file or a folder"],
          ["text", "Some text"],
        ]}
        chosen={what}
        onPick={setWhat}
      />,
      <div hidden={what !== "path"}>
        <PathPicker label="What to send" kind="any" purpose="send" value={preset.path} dropSurface={surface} onChange={setPath} />
      </div>,
      what === "text" && (
        <textarea
          className="text-input share-text"
          placeholder="Type or paste the text to send"
          aria-label="Text to send"
          spellCheck={false}
          value={text}
          onChange={e => setText(e.target.value)}
        />
      ),
      what === "text" && <p className="field-hint">The text shows in the Activity panel until its task is cleared.</p>,
    ),
    what === "path" &&
      step(
        "How to send",
        <div className="share-programs">{choiceCards(WAYS, { value: way, onPick: setWay })}</div>,
        accepting && input.controls,
      ),
    asked && step("Locked with", proposal.controls),
    direct &&
      step(
        "How it travels",
        <p className="share-via">
          {`Encrypted on the way, through ${PROGRAM_NAMES[program]}. The other machine takes it with ${PROGRAM_NAMES[program]} or StackOps.`}
        </p>,
        what === "path" && (
          <Switch
            label="Protect it with a password"
            hint="It stays encrypted after it arrives, until it is opened with the same password."
            value={lock}
            onChange={setLock}
          />
        ),
        lock &&
          what === "path" &&
          textBox(password, {
            type: "password",
            placeholder: "The password to protect it with",
            "aria-label": "Password",
            autoComplete: "new-password",
            onChange: e => setPassword(e.target.value),
          }),
      ),
    direct &&
      moreStep(
        canZip ? "The program, your own code, zip the folder" : "The program, your own code",
        pickOne(
          PROGRAMS.map(([id, name, text]) => [id, name, id === "croc" && !tools.croc ? "croc is not installed on this machine. Sending installs it first." : text]),
          { value: program, blocked, onPick: setProgram },
        ),
        field(
          "Code",
          textBox(code, { placeholder: "Made up for you", onChange: e => setCode(e.target.value) }),
          "Both sides use the same code.",
        ),
        canZip && (
          <Switch label="Zip the folder first" hint="It travels as one file and is unpacked by whoever receives it." value={zip} onChange={setZip} />
        ),
      ),
    goRow(
      !busy && problem,
      button({
        label,
        glyph: asked ? "qr" : "up",
        tone: "primary",
        disabled: busy || !!problem,
        onclick: async () => (!installs || (await confirmInstall("croc", action))) && start(send),
      }),
    ),
  );
}

export const { open, Page } = sharePart({
  share: SHARE,
  lede: "Send files or folders with a code or QR request. For text, use a transfer code.",
  kinds: ["send"],
  runningTitle: "Being sent now",
  Form,
});
