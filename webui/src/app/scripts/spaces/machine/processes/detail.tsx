import { Children, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "../../../controls";
import { type ProcessNode, type ProcessPage, ancestors } from "./model";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { HttpError } from "../../../../../scripts/state";
import { icon, shellQuote } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { showSheet } from "../../../overlays";
import { button, callout, copyText, glyphTile, keyValue, notice, pathChip, pill, skeleton } from "../../../widgets";
import { hueOf, plural } from "../../../words";
import { readDetail } from "./api";
import { HEAVY_CPU, HEAVY_MEMORY, LOCKS, ROLES, TOOL_PATH, ageText, cpuText, memoryText, processCount, startedText, statusOf } from "./words";

const REACH = { local: "this machine only", network: "open to the network" };
const UNREAD = {
  ended: "It has ended, so there is nothing more to read.",
  foreign: "It belongs to another account. Its folder, ports and files can only be read when StackOps runs as an administrator.",
};

function relative(process: ProcessNode, grouped: boolean, onShow: (key: string) => void) {
  const cpu = <span className="num">{cpuText(grouped ? process.groupCpu : process.cpu)}</span>;
  const memory = <span className="num">{memoryText(grouped ? process.groupMemory : process.memory)}</span>;
  const size = grouped && process.groupSize > 0 && (
    <b className="procs-size" title={`${process.name} and the ${processCount(process.groupSize)} it started`}>
      {String(process.groupSize + 1)}
    </b>
  );
  return (
    <li key={process.key}>
      <button type="button" onClick={() => onShow(process.key)}>
        <strong>{process.name}</strong>
        {size}
        <span className="dim">{`ID ${process.pid}`}</span>
        <span className="spacer" />
        {cpu}
        {memory}
        {icon("arrow", 13)}
      </button>
    </li>
  );
}

function CopyCommand({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1200);
    return () => clearTimeout(timer);
  }, [copied]);
  return button({
    label: copied ? "Copied" : "Copy",
    glyph: copied ? "check" : "copy",
    small: true,
    onclick: async () => setCopied(await copyText(text, "Select the command and copy it by hand.")),
  });
}

function restOf(detail: Wire.ProcessDetail, process: ProcessNode) {
  const { lock } = process;
  const command = detail.arguments.length > 0 ? detail.arguments.map(shellQuote).join(" ") : process.command;
  const sockets = detail.waiting.map((socket, index) => (
    <li key={index}>
      <strong className="num">{String(socket.port)}</strong>
      <span className="dim">{`${socket.protocol} · ${socket.reach === "address" ? `on ${socket.address}` : REACH[socket.reach]}`}</span>
    </li>
  ));
  return [
    lock !== "" && !detail.readable && <p className="procs-aside">{UNREAD[lock]}</p>,
    command && (
      <section>
        <h3>Command</h3>
        <pre className="procs-command-block">{command}</pre>
        <CopyCommand text={command} />
      </section>
    ),
    keyValue([
      ["Program", detail.program && pathChip(detail.program)],
      ["Folder", detail.folder && pathChip(detail.folder)],
      ["Threads", detail.threads !== null && detail.threads.toLocaleString()],
      ["Connections", detail.connections > 0 && `${plural(detail.connections, "connection")} open to other programs or machines`],
    ]),
    sockets.length > 0 && (
      <section>
        <h3>Listening on</h3>
        <ul className="procs-sockets">{sockets}</ul>
      </section>
    ),
    detail.open_file_count > 0 && (
      <details className="fold">
        <summary>
          {icon("chevron", 13)}
          <span>Open files</span>
          <b>{detail.open_file_count.toLocaleString()}</b>
        </summary>
        <ul className="procs-files">
          {detail.open_files.map((path, index) => (
            <li key={index}>{pathChip(path)}</li>
          ))}
        </ul>
        {detail.open_file_count > detail.open_files.length && <p className="dim">{`The first ${detail.open_files.length} are listed.`}</p>}
      </details>
    ),
  ];
}

// Everything about one process, beside the list. Its figures and its relatives follow the page's readings; the command, the folder, the
// ports and the files are read once when it is shown. `page` gives the current reading, a way to hear of new ones, and the page's actions.
type Details = { activity: AppContext["activity"]; process: ProcessNode; page: ProcessPage };
export function openDetail(props: Details) {
  return showSheet({ label: props.process.name, wide: true }, close => <Details {...props} close={close} />);
}

function Details({ activity, process, page, close }: Details & { close(): void }) {
  const model = useSyncExternalStore(page.watch, page.model);
  const [selected, setSelected] = useState(process);
  const found = model.byKey.get(selected.key);
  const known = found ?? selected;
  const [detail, setDetail] = useState<Wire.ProcessDetail | null>();
  const [error, setError] = useState("");
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (found) setSelected(found);
  }, [found]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setDetail(undefined);
    setError("");
    body.current?.scrollTo(0, 0);
    readDetail(known, signal).then(
      result => {
        if (!signal.aborted) setDetail(result);
      },
      (reason: unknown) => {
        if (signal.aborted) return;
        setDetail(null);
        if (!(reason instanceof HttpError && reason.status === 404)) setError(reason instanceof Error ? reason.message : String(reason));
      },
    );
    return () => controller.abort();
  }, [known.key]);
  const status = statusOf(found ? known.status : "zombie");
  const role = ROLES[known.role];
  const lock = found ? LOCKS[known.lock] : "It has ended.";
  const scale = page.scale();
  const chain = found ? ancestors(found) : [];
  const started = found ? [...found.children].sort((a, b) => (b.groupMemory ?? 0) - (a.groupMemory ?? 0)) : [];
  const show = (key: string) => {
    const target = model.byKey.get(key);
    if (target) setSelected(target);
  };
  const figure = (
    label: string,
    value: number | null,
    group: number | null,
    maximum: number,
    threshold: number,
    format: (value: number | null) => string,
  ) => (
    <div className={found && (value ?? 0) >= threshold ? "procs-detail-figure heavy" : "procs-detail-figure"}>
      <span className="overline">{label}</span>
      <strong>{found ? format(value) : "—"}</strong>
      <i className="procs-bar" style={{ "--share": found ? Math.min((value ?? 0) / maximum, 1) : 0 } as React.CSSProperties} />
      <small className="dim">
        {found && known.groupSize > 0 && group !== null && `${format(group)} with the ${processCount(known.groupSize)} it started`}
      </small>
    </div>
  );
  return (
    <>
      <div className="sheet-body procs-detail" ref={body}>
        <header className="tool-head">
          <span className="procs-detail-tile">{glyphTile("cpu", hueOf(known.name), 56)}</span>
          <div>
            <span className="overline">Process</span>
            <h1>{known.name}</h1>
            <p title={startedText(known.started)}>
              ID {known.pid} · {known.user} · started {ageText(known.started, model.taken_at)}
            </p>
            <div className="procs-detail-pills">
              {pill(found ? status.label : "Ended", found && status.tone === "busy" ? "good" : "")}
              {role && pill(role.label, role.tone)}
            </div>
          </div>
        </header>
        <div className="procs-detail-warnings">
          {!found && callout({ tone: "", title: "This process has ended", text: "What is below is how it was when it was last read." })}
          {found && role && callout({ tone: role.risky ? "warn" : "", title: role.label, text: role.warning })}
          {found && known.lock && callout({ tone: "", title: "It cannot be stopped from here", text: LOCKS[known.lock] })}
        </div>
        <div className="procs-detail-figures">
          {figure("CPU", known.cpu, known.groupCpu, scale.cpu, HEAVY_CPU, cpuText)}
          {figure("Memory", known.memory, known.groupMemory, scale.memory, HEAVY_MEMORY, memoryText)}
        </div>
        <div className="procs-detail-rest">
          {error
            ? notice({ glyph: "alert", tone: "bad", title: "The rest could not be read", body: error })
            : detail === undefined
              ? skeleton(3, "row")
              : detail && Children.toArray(restOf(detail, known))}
        </div>
        {chain.length > 0 && (
          <section>
            <h3>Started by</h3>
            <ol className="procs-relatives">{chain.map(item => relative(item, false, show))}</ol>
          </section>
        )}
        {started.length > 0 && (
          <section>
            <h3>It started {processCount(started.length)}</h3>
            <ul className="procs-relatives">{started.map(item => relative(item, true, show))}</ul>
          </section>
        )}
      </div>
      <div className="sheet-foot">
        {agentButton(activity, {
          title: known.name,
          commands: [TOOL_PATH],
          about: "One process running on this machine: what it uses, what started it and what it started.",
          notes: [`The process on screen is “${known.name}”, process ID ${known.pid}.`],
          ideas: ["What is this process, and is it safe to stop?"],
        })}
        <Button
          glyph="branch"
          disabled={!found}
          onClick={() => {
            close();
            page.reveal(known.key);
          }}
        >
          Show in the tree
        </Button>
        <span className="spacer" />
        <Button disabled={!!lock} title={lock} onClick={() => page.stop([known], true)}>
          Force stop
        </Button>
        <Button primary glyph="stop" disabled={!!lock} title={lock} onClick={() => page.stop([known], false)}>
          Stop
        </Button>
      </div>
    </>
  );
}
