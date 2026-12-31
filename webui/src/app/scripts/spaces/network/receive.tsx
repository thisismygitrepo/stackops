import { useEffect, useState } from "react";
import type * as Wire from "../../../../api/contracts";
import { splitArguments } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { listFolder, noteRecentPath } from "../../path_picker/api";
import { PathPicker } from "../../path_picker/box";
import { button, copyChip, pathChip, textBox } from "../../widgets";
import { formatBytes, plural } from "../../words";
import { cardHead } from "./kit";
import { pickOne } from "./share/access";
import { goRow, shareForm, step } from "./share/form";
import { SHARES, confirmInstall, linkPanel, reasonIn, receiptOf, type Received } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";
type Arrival = { path: string; size: number | null };
type Program = "croc" | "wormhole";

const SHARE = SHARES.receive;
const PROGRAM_NAMES = { croc: "croc", wormhole: "Magic Wormhole" };
const WAYS = [
  ["code", "I have a code", "The sender started first and shows a code."],
  ["propose", "Make the code here", "This machine makes up a code and a password and waits. The sender runs one command, and what arrives is decrypted here."],
];
// Words of a pasted command that are not the code: the command itself in any of the forms a sender shows it.
const COMMAND_WORDS = new Set([
  ..."stackops devops d network nw n receive rx r croc export -- --yes uvx --from magic-wormhole wormhole w --backend -b --accept-file".split(" "),
]);
// The code Magic Wormhole makes up: a number and two words, such as 7-guitarist-revenge.
const WORMHOLE_CODE = /^\d{1,3}-[a-z]+-[a-z]+$/i;

// The code, the relay and the program in what was typed or pasted: a bare code, or a sender's whole line such as
// `CROC_SECRET=… croc --relay host:443 --yes` or `devops network receive --backend wormhole 7-guitarist-revenge`.
function readCode(typed: string) {
  let code = "";
  let relay = "";
  const words = splitArguments(typed);
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    if (word === "--relay") relay = words[(index += 1)] ?? "";
    else if (word.startsWith("CROC_SECRET=")) code = word.slice("CROC_SECRET=".length);
    else if (!COMMAND_WORDS.has(word) && !word.startsWith("-") && code === "") code = word;
  }
  const program: Program = !relay && (words.some(word => /wormhole/.test(word)) || WORMHOLE_CODE.test(code)) ? "wormhole" : "croc";
  return { code, relay, program };
}

function Form({ overview: { tools }, preset, task }: ShareContext) {
  const { busy, start, launch, setProgress, finish, close } = task;
  const [typed, setTyped] = useState("");
  const [way, setWay] = useState("code");
  const [chosen, setChosen] = useState<Program>();
  const [into, setInto] = useState<Wire.PathMeasure | null>(null);
  useEffect(() => {
    if (preset.code_args) setTyped(Array.isArray(preset.code_args) ? preset.code_args.join(" ") : preset.code_args);
    if (preset.propose) setWay("propose");
  }, [preset]);
  const { code, relay, program: read } = readCode(typed);
  // The program is read off the code. `chosen` is the person saying it was the other one.
  const program = way === "propose" ? "croc" : (chosen ?? read);
  const other = program === "croc" ? "wormhole" : "croc";
  const installs = program === "croc" && !tools.croc;
  const problem = [
    way === "code" && !code && "Type the code the sender shows.",
    way === "code" && program === "wormhole" && !tools.uvx && "Magic Wormhole runs through uv, which was not found on this machine.",
    way === "propose" && !tools.gpg && "Making the code here needs GnuPG, which is not installed on this machine.",
    !into && "Choose the folder it goes into.",
  ].find(Boolean);
  const action = way === "code" ? "receive" : "wait for the sender";
  const label = installs && (way === "propose" || code) ? `Install croc and ${action}` : action.replace(/^./, first => first.toUpperCase());

  async function receive(signal: AbortSignal) {
    if (!into || problem) return;
    const before = new Map((await listFolder(into.path)).entries.map(entry => [entry.name, entry.modified]));
    const install = installs ? ["--install-dep"] : [];
    const title = way === "code" ? "Receiving" : "Getting ready to receive";
    const run = await launch(title, installs ? "Installing croc first" : "Reaching the sender", {
      title: way === "code" ? "Receive files" : "Wait for files",
      emoji: SHARE.emoji,
      workingDirectory: into.path,
      arguments: [
        ...SHARE.path.split(" "),
        ...install,
        ...(way === "propose" ? ["--propose", "--json"] : program === "wormhole" ? ["--backend", "wormhole", code] : relay ? ["--", "--relay", relay, code] : [code]),
      ],
    });
    let arrived: Arrival[] | null = null;
    if (way === "propose") {
      const offer = await receiptOf<Received>(run, answer => answer.status === "waiting" || answer.status === "completed", signal);
      if (offer?.status === "waiting") {
        setProgress({
          title,
          run,
          note: "Waiting for the sender. It can start at any time.",
          extra: (
            <section className="network-card">
              {cardHead("On the machine that has the file")}
              {linkPanel(offer.send_command, {
                title: "Run this there",
                note: "Replace <path> with the file or the folder. A phone can scan the code to carry the command over.",
                link: false,
              })}
              <div className="share-code">
                <span>The code</span>
                {copyChip(offer.code)}
              </div>
              {offer.password && (
                <div className="share-code">
                  <span>The password</span>
                  {copyChip(offer.password)}
                </div>
              )}
            </section>
          ),
        });
      }
      const done = await receiptOf<Received>(run, answer => answer.status === "completed", signal);
      arrived = done?.status === "completed" ? done.paths.map(path => ({ path, size: null })) : null;
    }
    if (signal.aborted) return;
    const end = await run.ended;
    if (signal.aborted) return;
    const consoleButton = button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run?.show() });
    if (way === "code" && end.ok) {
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
        body: end.stopped ? "" : reasonIn(end.text) || "The command gave no reason.",
        actions: [consoleButton, close],
      });
  }

  return shareForm(
    undefined,
    step(
      "The code",
      pickOne(WAYS, { value: way, onPick: setWay }),
      way === "code" && (
        <div>
          {textBox(typed, {
            placeholder: "7121-donor-olympic-bicycle, or the whole command the sender shows",
            "aria-label": "Code",
            onChange: e => {
              setTyped(e.target.value);
              setChosen(undefined);
            },
          })}
        </div>
      ),
      way === "code" && code !== "" && (
        <p className="share-read">
          <span>
            {`Code ${code}, sent with ${PROGRAM_NAMES[program]}${relay ? ` through the relay ${relay}` : ""}.`}
            {installs && " croc is not installed on this machine, so it is installed first."}
          </span>
          {!relay && (
            <button type="button" className="link" onClick={() => setChosen(other)}>
              {`It was ${PROGRAM_NAMES[other]}`}
            </button>
          )}
        </p>
      ),
    ),
    step(
      "Where it goes",
      <PathPicker label="Folder to receive into" kind="folder" purpose="receive" value={state.settings.workingDirectory} onChange={setInto} />,
    ),
    goRow(
      !busy && problem,
      button({
        label,
        glyph: "download",
        tone: "primary",
        disabled: busy || !!problem,
        onclick: async () => (!installs || (await confirmInstall("croc", action))) && start(receive),
      }),
    ),
  );
}

export const { open, Page } = sharePart({
  share: SHARE,
  lede: "Take what another machine sends, into a folder of this one.",
  kinds: ["receive"],
  runningTitle: "Being received now",
  Form,
});
