import { useEffect, useState } from "react";
import { useShareTask } from "./share/task";
import type * as Wire from "../../../../api/contracts";
import { splitArguments } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { listFolder, noteRecentPath } from "../../path_picker/api";
import { PathPicker } from "../../path_picker/box";
import { explainButton } from "../../explainer/open";
import { button, copyChip, pathChip, textBox } from "../../widgets";
import { formatBytes, plural } from "../../words";
import { cardHead, reason } from "./kit";
import { pickOne } from "./share/access";
import { SHARES, linkPanel, reasonIn, receiptOf, type Received } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";
type Arrival = { path: string; size: number | null };

const SHARE = SHARES.receive;
const WAYS = [
  ["code", "I have a code", "The sender started first and shows a code. Type it here, or paste the whole command it shows."],
  [
    "propose",
    "Make the code here",
    "This machine makes up a code and a password and waits. The sender runs one command, and what arrives is decrypted here.",
  ],
];
// Words of a pasted command that are not the code: the command itself in any of the forms a sender shows it.
const COMMAND_WORDS = new Set(["stackops", "devops", "d", "network", "nw", "n", "receive", "rx", "r", "croc", "export", "--", "--yes"]);

// The code and the relay in what was typed or pasted: a bare code, or a sender's whole line such as `CROC_SECRET=… croc --relay host:443 --yes`.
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
  return { code, relay };
}

function Form({ context, overview: { tools }, preset, reload }: ShareContext) {
  const { outcome, busy, start, launch, setProgress, finish, close } = useShareTask(context.activity, reload);
  const [typed, setTyped] = useState("");
  const [way, setWay] = useState("code");
  const [into, setInto] = useState<Wire.PathMeasure | null>(null);
  useEffect(() => {
    if (preset.code_args) setTyped(Array.isArray(preset.code_args) ? preset.code_args.join(" ") : preset.code_args);
    if (preset.propose) setWay("propose");
  }, [preset]);
  const { code, relay } = readCode(typed);
  const problem = [
    way === "code" && !code && "Type the code the sender shows.",
    way === "propose" && !tools.gpg && "Making the code here needs GnuPG, which is not installed on this machine.",
    !into && "Choose the folder it goes into.",
  ].find(Boolean);
  const label = `${tools.croc ? "" : "Install croc and "}${way === "code" ? "receive" : "wait for the sender"}`.replace(/^./, first =>
    first.toUpperCase(),
  );

  async function receive(signal: AbortSignal) {
    if (!into || problem) return;
    const before = new Map((await listFolder(into.path)).entries.map(entry => [entry.name, entry.modified]));
    const install = tools.croc ? [] : ["--install-dep"];
    const title = way === "code" ? "Receiving" : "Getting ready to receive";
    const run = await launch(title, tools.croc ? "Reaching the sender" : "Installing croc first", {
      title: way === "code" ? "Receive files" : "Wait for files",
      emoji: SHARE.emoji,
      workingDirectory: into.path,
      arguments: [
        ...SHARE.path.split(" "),
        ...(way === "propose" ? ["--propose", "--json"] : relay ? ["--", "--relay", relay, code] : [code]),
        ...install,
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

  return (
    <div className="network-stack">
      {outcome}
      <div className="network-grid">
        <section className="network-card">
          {cardHead("How it starts")}
          {pickOne(WAYS, { value: way, onPick: setWay })}
          {way === "code" ? (
            <div className="network-stack">
              {textBox(typed, {
                placeholder: "7121-donor-olympic-bicycle, or the command the sender shows",
                "aria-label": "Code",
                onChange: e => setTyped(e.target.value),
              })}
              <p className="field-hint">{code === "" ? "" : `Code ${code}${relay ? `, through the relay ${relay}` : ""}`}</p>
            </div>
          ) : (
            <>
              {reason("What arrives this way is always encrypted, so this machine needs GnuPG to open it.")}
              {explainButton("receive-propose", { label: "How this works", small: true })}
            </>
          )}
        </section>
        <div className="network-stack">
          <section className="network-card">
            {cardHead("Where it goes")}
            <PathPicker label="Folder to receive into" kind="folder" purpose="receive" value={state.settings.workingDirectory} onChange={setInto} />
          </section>
          <div className="share-go">
            <span className="share-problem">{!busy && problem}</span>
            {button({ label, glyph: "download", tone: "primary", disabled: busy || !!problem, onclick: () => start(receive) })}
          </div>
        </div>
      </div>
    </div>
  );
}

export const { open, Page } = sharePart({
  share: SHARE,
  lede: "Take a file or a folder another machine sends. Use the code the sender shows, or make the code here and let the sender run one command.",
  kinds: ["receive"],
  runningTitle: "Transfers waiting or under way",
  runningEmpty: "Nothing is being received on this machine right now.",
  Form,
});
