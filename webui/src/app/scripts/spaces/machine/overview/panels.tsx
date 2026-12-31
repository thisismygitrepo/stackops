import type { CSSProperties, ReactNode } from "react";
import type * as Wire from "../../../../../api/contracts";
import { Icon } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { Tile } from "../../../cards";
import type { AppContext } from "../../../context";
import { pill } from "../../../widgets";
import { formatBytes, hueOf, titleOf } from "../../../words";
import { countsOf } from "../devices/model";
import { diskName, size } from "../devices/words";
import type { ProcessModel } from "../processes/model";
import { LEVELS, busiest, levelOf, roomOf } from "./health";

// A way into one of the machine's views: a tool of the command tree, shown under its own name and icon, or a page that has no command.
export type Door = { blurb: string } & ({ tool: string } | { href: string; emoji: string; title: string });
type Part<T> = { data?: T; failed?: boolean };
const NAMED = 2;
const PRESSURE = { bad: "Almost full", warn: "Getting full" };

function DoorRow({ door, tools }: { door: Door; tools: AppContext["tools"] }) {
  const node = "tool" in door ? state.nodes.get(door.tool) : undefined;
  if ("tool" in door && !node) return null;
  const title = node ? titleOf(node) : "title" in door ? door.title : "";
  const content = (
    <>
      <Tile emoji icon={node ? node.icon || "✨" : "emoji" in door ? door.emoji : ""} hue={hueOf(node?.path ?? title)} size={34} />
      <span className="mach-door-text">
        <strong>{title}</strong>
        <span>{door.blurb}</span>
      </span>
      <Icon name="arrow" size={14} />
    </>
  );
  return node ? (
    <button className="mach-door" type="button" onClick={() => tools.open(node.path)}>
      {content}
    </button>
  ) : (
    <a className="mach-door" href={"href" in door ? door.href : undefined}>
      {content}
    </a>
  );
}

function Meter({ label, percent, levels }: { label: string; percent: number; levels: number[] }) {
  return (
    <div
      className="mach-meter"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      data-level={levelOf(percent, levels)}
    >
      <i style={{ "--share": Math.min(percent, 100) / 100 } as CSSProperties} />
    </div>
  );
}

// One of the page's three panels: what there is to know at the top, and under it the views that go deeper.
function Panel({ label, doors, tools, children }: { label: string; doors: Door[]; tools: AppContext["tools"]; children: ReactNode }) {
  return (
    <section className="mach-panel">
      <div className="mach-vital">
        <h2 className="overline">{label}</h2>
        {children}
      </div>
      <nav className="mach-doors" aria-label={label}>
        {doors.map(door => (
          <DoorRow key={"tool" in door ? door.tool : door.href} door={door} tools={tools} />
        ))}
      </nav>
    </section>
  );
}

const waiting = (
  <>
    <div className="skeleton mach-wait" />
    <div className="skeleton mach-wait short" />
  </>
);
const missing = (what: string, retry: () => void) => (
  <p className="mach-missing">
    {what} could not be read.{" "}
    <button className="link" type="button" onClick={retry}>
      Try again
    </button>
  </p>
);
type Shared = { doors: Door[]; tools: AppContext["tools"]; retry(): void };

export function AboutPanel({ specs, model, ...shared }: Shared & { specs: Part<Wire.MachineSpecs>; model?: ProcessModel }) {
  const { data } = specs;
  const system = data && (data.system === "Darwin" ? `macOS · ${data.distro || data.release}` : data.distro || data.system);
  const facts = [
    ["System", system ?? state.boot.platform],
    ["Processor", [data?.machine, model && `${model.machine.cores} cores`].filter(Boolean).join(" · ")],
    ["Memory", model && formatBytes(model.machine.memory_total)],
    ["Signed in as", data?.user ?? state.boot.user],
  ] as const;
  return (
    <Panel label="This machine" {...shared}>
      <strong className="mach-figure mach-name" title={data?.hostname ?? state.boot.host}>
        {(data?.hostname ?? state.boot.host).replace(/\.local$/, "")}
      </strong>
      <dl className="mach-facts">
        {facts.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd title={value}>{value}</dd>
              </div>
            ),
        )}
      </dl>
    </Panel>
  );
}

export function StoragePanel({ storage, ...shared }: Shared & { storage: Part<Wire.StoragePicture> }) {
  const picture = storage.data;
  const room = picture && roomOf(picture);
  const counts = picture && countsOf(picture);
  const used = room ? (1 - room.free / room.total) * 100 : 0;
  const level = levelOf(used, LEVELS.disk);
  const names = counts?.plugged.map(diskName) ?? [];
  return (
    <Panel label="Storage" {...shared}>
      {storage.failed ? (
        missing("The disks", shared.retry)
      ) : !picture ? (
        waiting
      ) : (
        <>
          <div className="mach-headline">
            <strong className="mach-figure num">{room ? size(room.free) : "—"}</strong>
            <span>{room ? `free of ${size(room.total)}` : "No internal disk was found"}</span>
            {level && pill(PRESSURE[level], level)}
          </div>
          {room && <Meter label="Disk space in use" percent={used} levels={LEVELS.disk} />}
          <p className="mach-note">
            {names.length
              ? `Plugged in: ${names.slice(0, NAMED).join(", ")}${names.length > NAMED ? ` and ${names.length - NAMED} more` : ""}.`
              : "Nothing is plugged in."}
            {counts && counts.waiting > 0 && ` ${counts.waiting === 1 ? "One volume is" : `${counts.waiting} volumes are`} not mounted.`}
          </p>
        </>
      )}
    </Panel>
  );
}

// What starts on its own, in one line. It is read apart from the rest and left out where the system does not say.
function startupNote({ starting, off }: Wire.StartupCount) {
  const starts = `${starting.toLocaleString()} ${starting === 1 ? "program starts" : "programs start"} on their own`;
  return off > 0 ? `${starts}, and ${off.toLocaleString()} ${off === 1 ? "is" : "are"} turned off.` : `${starts}.`;
}

export function ActivityPanel({ busy, startup, ...shared }: Shared & { busy: Part<ProcessModel>; startup?: Wire.StartupCount }) {
  const model = busy.data;
  const machine = model?.machine;
  const memory = machine ? (machine.memory_used / machine.memory_total) * 100 : 0;
  const cpu = model && busiest(model, "groupCpu")?.name;
  const most = model && busiest(model, "groupMemory")?.name;
  const note =
    cpu && most
      ? cpu === most
        ? `${cpu} uses the most CPU and memory.`
        : `${cpu} uses the most CPU, ${most} the most memory.`
      : cpu
        ? `${cpu} uses the most CPU.`
        : most
          ? `${most} uses the most memory.`
          : "";
  return (
    <Panel label="Activity" {...shared}>
      {busy.failed ? (
        missing("The processes", shared.retry)
      ) : !model || !machine ? (
        waiting
      ) : (
        <>
          <div className="mach-pair">
            <div>
              <div className="mach-headline">
                <strong className="mach-figure num">{machine.cpu === null ? "—" : `${Math.round(machine.cpu)}%`}</strong>
                <span>{machine.cpu === null ? "Measuring" : "CPU"}</span>
              </div>
              <Meter label="CPU in use" percent={machine.cpu ?? 0} levels={LEVELS.cpu} />
            </div>
            <div>
              <div className="mach-headline">
                <strong className="mach-figure num">{formatBytes(machine.memory_used)}</strong>
                <span>of {formatBytes(machine.memory_total)} memory</span>
              </div>
              <Meter label="Memory in use" percent={memory} levels={LEVELS.memory} />
            </div>
          </div>
          <p className="mach-note">{note}</p>
        </>
      )}
      {startup && <p className="mach-note">{startupNote(startup)}</p>}
    </Panel>
  );
}
