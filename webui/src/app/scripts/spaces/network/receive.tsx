import { useEffect, useState } from "react";
import type * as Wire from "../../../../api/contracts";
import { state } from "../../../../scripts/state";
import { listFolder, noteRecentPath } from "../../path_picker/api";
import { PathPicker } from "../../path_picker/box";
import { button, pathChip } from "../../widgets";
import { formatBytes, plural } from "../../words";
import { typeWhenAsked } from "../dotfiles/kit";
import { choiceCards } from "./kit";
import { pickOne } from "./share/access";
import { goRow, shareForm, step } from "./share/form";
import { SHARES, confirmInstall, reasonIn, receiptOf, type Received } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";
import { proposalCard } from "./share/transfer_cards";
import { useTransferInput } from "./share/transfer_input";

type Arrival = { path: string; size: number | null };
const SHARE = SHARES.receive;
const PASSWORD_PROMPT = "Enter symmetric GPG decryption password:";
const WAYS = [
  ["code", "I have a code", "Enter a code or scan the sender’s QR code."],
  ["propose", "Propose with QR code", "Create a QR code for the sender and wait here."],
];
const LOCKS = [
  ["symmetric", "Generated password", "The QR code includes the password. Share it only with the sender."],
  ["asymmetric", "GPG key", "Use a key on this machine or create a one-time key if none is available. The private key stays here."],
];

function Form({ overview: { tools }, preset, task }: ShareContext) {
  const { busy, start, launch, setProgress, finish, close } = task;
  const [way, setWay] = useState("code");
  const [encryption, setEncryption] = useState("symmetric");
  const [into, setInto] = useState<Wire.PathMeasure | null>(null);
  const input = useTransferInput("receive", busy);
  useEffect(() => {
    if (preset.code_args) input.update(Array.isArray(preset.code_args) ? preset.code_args.join(" ") : preset.code_args, false);
    if (preset.propose) {
      setWay("propose");
      if (preset.encryption === "asymmetric" || preset.encryption === "a") setEncryption("asymmetric");
    }
  }, [preset]);

  const propose = way === "propose";
  const program = propose ? "croc" : input.program;
  const lock = propose ? undefined : input.transfer?.lock;
  const installs = program === "croc" && !tools.croc;
  const problem = [
    !propose && input.problem,
    program === "wormhole" && !tools.uvx && "Magic Wormhole runs through uv, which was not found on this machine.",
    (propose || lock) && !tools.gpg && "This transfer needs GnuPG, which is not installed on this machine.",
    !into && "Choose the folder it goes into.",
  ].find(Boolean);
  const action = propose ? "create QR code and wait" : lock ? "receive and decrypt" : "receive";
  const label = installs && (propose || input.transfer) ? `Install croc and ${action}` : action.replace(/^./, first => first.toUpperCase());

  async function receive(signal: AbortSignal) {
    if (!into || problem) return;
    const before = propose ? null : new Map((await listFolder(into.path)).entries.map(entry => [entry.name, entry.modified]));
    const args = [...SHARE.path.split(" "), ...(installs ? ["--install-dep"] : [])];
    if (propose) args.push("--propose", "--encryption", encryption, "--json");
    else {
      if (!input.transfer) return;
      const { code, relay } = input.transfer;
      if (program === "wormhole") args.push("--backend", "wormhole");
      if (lock) args.push("--encryption", lock.kind === "password" ? "symmetric" : "asymmetric");
      if (relay) args.push("--", "--relay", relay);
      args.push(code);
    }
    const note = installs ? "Installing croc first" : propose ? "Preparing the request" : "Reaching the sender";
    const run = await launch(propose ? "Creating QR code" : "Receiving", note, {
      title: propose ? "Wait for files" : "Receive files",
      emoji: SHARE.emoji,
      workingDirectory: into.path,
      interactive: lock?.kind === "password",
      arguments: args,
    });
    let arrived: Arrival[] | null = null;
    const handed = lock?.kind === "password" ? await typeWhenAsked(run.task, PASSWORD_PROMPT, lock.password, signal) : "typed";
    if (handed === "aborted") return;
    if (handed !== "typed" && handed !== "ended") run.stop();
    if (propose) {
      const offer = await receiptOf<Received>(run, answer => answer.status === "waiting" || answer.status === "completed", signal);
      if (offer?.status === "waiting") {
        setProgress({
          title: "Waiting for the sender",
          run,
          note: "Keep this page open until the transfer finishes.",
          extra: proposalCard(offer),
        });
      }
      const done = await receiptOf<Received>(run, answer => answer.status === "completed", signal);
      arrived = done?.status === "completed" ? done.paths.map(path => ({ path, size: null })) : null;
    }
    if (signal.aborted) return;
    const end = await run.ended;
    if (signal.aborted) return;
    const consoleButton = button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run.show() });
    if (before && end.ok) {
      input.update("", false);
      const after = (await listFolder(into.path)).entries;
      arrived = after
        .filter(entry => before.get(entry.name) !== entry.modified)
        .map(entry => ({ path: `${into.path}${into.path.includes("\\") ? "\\" : "/"}${entry.name}`, size: entry.size }));
    }

    if (end.ok && arrived?.length) {
      noteRecentPath("receive", into.path);
      finish({
        tone: "good",
        title: `${plural(arrived.length, "item")} arrived`,
        extra: (
          <ul className="share-running">
            {arrived.map(item => (
              <li className="share-none" key={item.path}>
                {pathChip(item.path)}
                {item.size !== null && <span>{formatBytes(item.size)}</span>}
              </li>
            ))}
          </ul>
        ),
        actions: [close],
      });
    } else if (end.ok)
      finish({
        tone: "good",
        title: "The transfer finished",
        body: `Nothing new shows in ${into.name || into.path}. If it was text, it is in the console.`,
        actions: [consoleButton, close],
      });
    else
      finish({
        tone: "bad",
        title: end.stopped ? "Receiving was stopped" : "Nothing was received",
        body:
          handed === "unsafe" || handed === "unseen"
            ? "No hidden password prompt appeared. The password was withheld."
            : end.stopped ? "" : reasonIn(end.text) || "The command gave no reason.",
        actions: [consoleButton, close],
      });
  }

  return shareForm(
    undefined,
    step(
      "How to receive",
      <div className="share-programs">{choiceCards(WAYS, { value: way, onPick: setWay })}</div>,
      propose ? pickOne(LOCKS, { value: encryption, onPick: setEncryption }) : input.controls,
    ),
    step(
      "Where it goes",
      <PathPicker label="Folder to receive into" kind="folder" purpose="receive" value={state.settings.workingDirectory} onChange={setInto} />,
    ),
    goRow(
      !busy && problem,
      button({
        label,
        glyph: propose ? "qr" : "download",
        tone: "primary",
        disabled: busy || !!problem,
        onclick: async () => (!installs || (await confirmInstall("croc", action))) && start(receive),
      }),
    ),
  );
}

export const { open, Page } = sharePart({
  share: SHARE,
  lede: "Use the sender’s code or create a QR code for them to scan.",
  kinds: ["receive"],
  runningTitle: "Being received now",
  Form,
});
