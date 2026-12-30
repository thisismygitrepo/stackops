import { useMemo, useState, useRef, useEffect, type ReactNode } from "react";
import { useProbe } from "../load";
import { PathField } from "../../path_picker/field";
import type { Activity } from "../../activity";
import { toast } from "../../../../scripts/dom";
import { api, state } from "../../../../scripts/state";
import { confirmAction, showDialog } from "../../overlays";
import { button, field, iconButton, pathChip, textBox } from "../../widgets";
import { formatBytes } from "../../words";
import { failureIn } from "../security/tools_kit";
import { outcomeCard, RunCard, startWatched } from "../security/tools_run";
import { downloadArguments, removeItem, startInTurn, uploadArguments, type DriveItem } from "./onedrive_api";
import { isFolder, joinPath } from "./onedrive_words";

type TransferDialog = { transfers: ReturnType<typeof useTransfers>; ask: ReactNode };
export type DriveTarget = { account: string; path: string; item: Pick<DriveItem, "type" | "name" | "size"> };
export type UploadTarget = { account: string; folder: string; names: string[] };

const CHECK_PAUSE_MILLISECONDS = 250;
let lastSaveFolder: string | null = null;

// A path as the command needs it: `~` is this machine's home, and a name that starts with a dash is anchored so it is not read as an option.
function localPath(typed: string) {
  const text = typed.trim();
  if (text === "~") return state.boot.home;
  if (text.startsWith("~/")) return `${state.boot.home}/${text.slice(2)}`;
  return text.startsWith("-") ? `./${text}` : text;
}
const lastPart = (path: string) =>
  path
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .pop()!;

type Task = Awaited<ReturnType<typeof startWatched>>;
type Job = { title: string; emoji: string; runArguments: string[]; doing: string; done: { title: string; extra: ReactNode[] }; onDone?: () => void };
type Entry = { id: number; title: string; task?: Task; result?: Parameters<typeof outcomeCard>[0] };

export function useTransfers(activity: Activity) {
  const [jobs, setJobs] = useState<Entry[]>([]);
  const serial = useRef(0);
  const pending = useRef(new Set<Task>()).current;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.forEach(task => task.show());
    };
  }, [pending]);
  async function run({ title, emoji, runArguments, doing, done, onDone }: Job) {
    const id = ++serial.current;
    const update = (change: Partial<Entry>) => setJobs(all => all.map(entry => (entry.id === id ? { ...entry, ...change } : entry)));
    const dismiss = () => setJobs(all => all.filter(entry => entry.id !== id));
    const close = iconButton("close", "Dismiss", dismiss);
    setJobs(all => [{ id, title: doing }, ...all]);
    try {
      const task = await startInTurn(() => startWatched(activity, { title, emoji, arguments: runArguments }));
      if (!mounted.current) task.show();
      pending.add(task);
      update({ task });
      const end = await task.ended;
      pending.delete(task);
      const actions = [button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: task.show }), close];
      update({
        task: undefined,
        result: end.ok
          ? { tone: "good", ...done, actions }
          : {
              tone: "bad",
              title: end.stopped ? title + " was stopped" : title + " did not work",
              body: end.stopped ? "" : failureIn(end.text),
              actions,
            },
      });
      if (end.ok) onDone?.();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      update({ result: { tone: "bad", title: title + " could not start", body: error.message, actions: [close] } });
    }
  }
  const cards = jobs.length > 0 && (
    <div className="od-transfers">
      {jobs.map(entry => (
        <div key={entry.id}>
          {entry.result ? (
            outcomeCard(entry.result)
          ) : (
            <RunCard title={entry.title} note={entry.task ? "" : "Starting…"} onStop={() => entry.task?.stop()} onShow={() => entry.task?.show()} />
          )}
        </div>
      ))}
    </div>
  );
  return { cards, run };
}

type UploadProps = TransferDialog & UploadTarget & { preset?: string; onDone: () => void };
export function openUpload(props: UploadProps) {
  return showDialog({ label: "Upload a file to OneDrive", size: "small od-dialog" }, close => <Upload {...props} close={close} />);
}

function Upload({ account, folder, names, preset, transfers, ask, onDone, close }: UploadProps & { close: () => void }) {
  const [file, setFile] = useState(preset ?? "");
  const [name, setName] = useState<string>();
  const [replace, setReplace] = useState(false);
  const target = (name ?? lastPart(file)).trim();
  function reason() {
    const typed = file.trim();
    if (typed === "") return "";
    if (/[\\/]$/.test(typed)) return "That is a folder. Choose a file.";
    if (target === "") return "Give the file a name on OneDrive.";
    if (target.includes("/")) return "A name cannot contain a slash.";
    if (names.includes(target) && !replace) return `${target} is already in this folder. Turn on “Replace” to overwrite it.`;
    return "";
  }
  const problem = reason();
  function submit() {
    if (problem || !file.trim()) return;
    close();
    transfers.run({
      title: `Upload of ${target}`,
      emoji: "📤",
      runArguments: uploadArguments(account, localPath(file), joinPath(folder, target), replace),
      doing: `Uploading ${target}`,
      done: { title: `${target} is on OneDrive`, extra: [<p>{`In ${folder === "/" ? "the top folder" : folder}.`}</p>] },
      onDone,
    });
  }

  return (
    <>
      <h2>Upload a file</h2>
      <p>{`It goes to ${folder === "/" ? "the top folder" : folder} of ${account}.`}</p>
      {field(
        "File on this computer",
        <PathField
          autoFocus
          value={file}
          label="File on this computer"
          kind="file"
          purpose="onedrive-upload"
          placeholder="Type a file's path, or pick one from the list"
          onInput={setFile}
          onPick={setFile}
        />,
      )}
      {field(
        "Name on OneDrive",
        textBox(name ?? lastPart(file), { placeholder: "The file's own name", onChange: e => setName(e.target.value || undefined) }),
      )}
      <button className="mini-toggle" type="button" role="switch" aria-checked={replace} onClick={() => setReplace(!replace)}>
        <i className="switch" />
        <span>Replace a file of the same name</span>
      </button>
      {problem && <p className="od-problem">{problem}</p>}
      <div className="dialog-actions">
        {ask}
        {button({ label: "Cancel", onclick: close })}
        {button({ label: "Upload", glyph: "up", tone: "primary", onclick: submit, disabled: !!problem || !file.trim() })}
      </div>
    </>
  );
}

export function openDownload(props: DriveTarget & TransferDialog) {
  return showDialog({ label: "Download a file from OneDrive", size: "small od-dialog" }, close => <Download {...props} close={close} />);
}

function Download({ account, path, item, transfers, ask, close }: DriveTarget & TransferDialog & { close: () => void }) {
  const [folder, setFolder] = useState(lastSaveFolder ?? state.settings.workingDirectory);
  const [name, setName] = useState(item.name);
  const target = name.trim();
  const reason = !target ? "Give the file a name." : /[\\/]/.test(target) ? "A name cannot contain a slash." : "";
  const query = useMemo(() => (!reason && folder.trim() ? { folder, target } : null), [reason, folder, target]);
  const result = useProbe(query, CHECK_PAUSE_MILLISECONDS, async ({ folder, target }) => {
    const { path: full } = await api.directory(folder.trim(), state.settings.workingDirectory);
    const { entries } = await api.paths(`${full}/${target}`, state.settings.workingDirectory);
    if (entries.some(entry => lastPart(entry) === target))
      throw new Error(`${target} is already in that folder. Downloads never overwrite: choose another name or folder.`);
    return full;
  });
  const problem = reason || result?.error?.message;
  const folderPath = result?.data;
  function submit() {
    if (!folderPath) return;
    const saved = `${folderPath}/${target}`;
    lastSaveFolder = folderPath;
    close();
    transfers.run({
      title: `Download of ${item.name}`,
      emoji: "📥",
      runArguments: downloadArguments(account, path, saved),
      doing: `Downloading ${item.name}`,
      done: { title: `${item.name} is downloaded`, extra: [<div className="sec-outcome-path">{pathChip(saved)}</div>] },
    });
  }

  return (
    <>
      <h2>Download {item.name}</h2>
      <p>
        {formatBytes(item.size ?? 0)} from {account}.
      </p>
      {field(
        "Save in",
        <PathField
          label="Folder on this computer"
          placeholder="Type a folder"
          kind="folder"
          purpose="onedrive-save"
          value={folder}
          onInput={setFolder}
          onPick={setFolder}
        />,
      )}
      {field("Name on this computer", textBox(name, { onChange: e => setName(e.target.value) }))}
      {problem && <p className="od-problem">{problem}</p>}
      <div className="dialog-actions">
        {ask}
        {button({ label: "Cancel", onclick: close })}
        {button({ label: "Download", glyph: "download", tone: "primary", onclick: submit, disabled: !folderPath })}
      </div>
    </>
  );
}

// Delete, after a yes: the drive moves the item to its recycle bin, from where OneDrive's site can bring it back.
export async function deleteItem({ account, path, item, onDone }: DriveTarget & { onDone: () => void }) {
  const what = isFolder(item) ? "The folder and everything in it go" : "It goes";
  if (
    !(await confirmAction({
      title: `Move “${item.name}” to the recycle bin?`,
      body: `${what} to the recycle bin of ${account}. OneDrive's site can restore it from there.`,
      confirm: "Move to recycle bin",
      tone: "danger",
    }))
  )
    return;
  try {
    await removeItem(account, path);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return toast(`${item.name} was not removed. ${error.message}`);
  }
  toast(`${item.name} is in the recycle bin.`, "info");
  onDone();
}
