import { icon } from "../../../../../scripts/dom";
import { capture } from "../../../data";
import { copyChip } from "../../../widgets";
import { plainText } from "../../../words";

// What each command the dry run prints means, by how it reads. One that is not listed is shown as it is, under a plain title.
export type InstallStep = { tone: string; title: string; detail: string; command?: string; extra?: React.ReactNode };

const MEANINGS = [
  { match: /^mkdir -p /, title: () => "Make the folder above it", detail: "The folder the source goes in has no folder to sit in yet." },
  {
    match: /^git clone /,
    title: () => "Download the source",
    detail: "A copy of the repository, in a folder of its own. Nothing else on this machine changes.",
  },
  {
    match: /^git fetch /,
    title: () => "Fetch what is new",
    detail: "Downloads what the repository this folder follows has. The files in the folder stay as they are.",
  },
  {
    match: /^git checkout (.+)$/,
    title: (found: RegExpMatchArray) => `Switch the folder to ${found[1]}`,
    detail: "Git stops here if that would overwrite changes that are not committed.",
  },
  {
    match: /^git pull /,
    title: () => "Bring the folder up to date",
    detail: "It only moves forward. If your commits and the ones waiting have gone separate ways, it stops and changes nothing.",
  },
  {
    match: /\ssync --no-dev$/,
    tone: "warn",
    title: () => "Set up the folder's own Python environment",
    detail:
      "The folder's .venv ends up with the packages StackOps needs to run and nothing else. Development tools installed there, such as a type checker, are taken out.",
  },
  {
    match: /\stool install .*--editable /,
    tone: "warn",
    title: () => "Install StackOps from the folder",
    detail: "uv replaces its stackops tool with one that runs straight from this folder.",
  },
];

const FOLDER_CHANGE = /^cd .+? && /;

// The commands in what the dry run printed, in order and as printed. It marks each one with an arrow, and prints the install's script as
// indented lines under a heading of its own. A script line that only changes folder is joined to the line after it, which runs there, so
// every command shown can be copied and run by itself.
function commandsIn(text: string) {
  const lines = [];
  let scripted = false;
  for (const line of text.split("\n")) {
    if (line.startsWith("➤ ")) {
      scripted = /script:\s*$/.test(line);
      if (!scripted) lines.push(line.slice(2).trim());
    } else if (scripted && /^\s+\S/.test(line)) lines.push(line.trim());
    else scripted = false;
  }
  const commands = [];
  let folder = "";
  for (const line of lines) {
    if (/^cd\s/.test(line) && !FOLDER_CHANGE.test(line)) folder = line;
    else {
      commands.push(folder ? `${folder} && ${line}` : line);
      folder = "";
    }
  }
  return commands;
}

// The command's own dry run, as steps. It changes nothing: the command prints what it would run and stops. A dry run the command refuses
// (a folder it cannot use, a depth below one) is thrown with what it said.
export async function readDryRun(runArguments: string[], signal: AbortSignal) {
  const result = await capture(runArguments, signal).catch((error: unknown) => {
    if (!(error instanceof Error) || error.name === "AbortError") throw error;
    throw new Error(plainText(error.message));
  });
  return commandsIn(result.text).map(command => {
    // What a command means is read from the command itself, without the folder it runs in.
    const bare = command.replace(FOLDER_CHANGE, "");
    const meaning = MEANINGS.find(candidate => candidate.match.test(bare));
    return meaning
      ? { command, tone: meaning.tone ?? "", title: meaning.title(bare.match(meaning.match)!), detail: meaning.detail }
      : { command, tone: "", title: "Run a command", detail: "" };
  });
}

// Steps in the order they run, joined by a line: the title in plain words, what it means, and the exact command where there is one.
export function stepList(steps: InstallStep[]) {
  return (
    <ol className="machine-install-steps">
      {steps.map((step, index) => (
        <li className={step.tone}>
          <i className="num">
            {step.tone === "you" ? "" : String(index + 1)}
            {step.tone === "you" && icon("power", 13)}
          </i>
          <div>
            <strong>{step.title}</strong>
            {step.detail && <p>{step.detail}</p>}
            {step.command && copyChip(step.command)}
            {step.extra}
          </div>
        </li>
      ))}
    </ol>
  );
}
