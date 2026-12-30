import { useCallback, useEffect, useRef, useState } from "react";
import type { PageProps } from "../../Panel";
import { Search } from "../../controls";
import { useStale } from "../../hooks";
import { route } from "../load";
import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import "../../../styles/cloud_mount.css";
import { formatClock } from "../../../../scripts/dom";
import { asError, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { backLink } from "../../space_kit";
import { button, copyChip, notice, pathChip, pill, sectionHead, skeleton } from "../../widgets";
import { readState } from "./mount_api";
import { RemoteCard, type MountActions } from "./mount_card";
import { needsStrip } from "./mount_needs";
import { useRunner } from "./mount_run";
import { openSetup, type SetupSeed } from "./mount_setup";
import { loadProblem, noAccounts, unreadableAccounts } from "./mount_states";
import { MOUNT_HASH, PATH, PLACE, blockOf, kindOf, listed, readPreset, shown } from "./mount_words";

// This page's stylesheet comes with the page, on its first visit, the way its script does. The page waits for it, so it is never drawn bare.

const MACHINE_HASH = "#/machine";
// A page left open is read again when the person comes back to its window, unless it was read this recently.
const FRESH_MILLISECONDS = 5000;
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
// With this many accounts the cards run past the window, and a box to filter them by name or service is worth its room.
const FILTER_FROM = 9;

const page = route(MOUNT_HASH);
export function open(context: AppContext, { preset }: { preset?: Preset } = {}) {
  const wanted = readPreset(preset);
  if (wanted.network) return context.tools.open(PATH, { preset, plain: true });
  const origin = location.hash === MOUNT_HASH ? MACHINE_HASH : location.hash || "#/";
  page.visit({ ...preset, origin });
}

export function Page({ context }: PageProps) {
  const { activity, tools } = context;
  const preset = page.usePreset();
  const origin = preset.origin ?? MACHINE_HASH;
  const [found, setFound] = useState<Wire.MountState>();
  const [problem, setProblem] = useState<Error>();
  const [loading, setLoading] = useState(false);
  const [readAt, setReadAt] = useState(0);
  const [search, setSearch] = useState("");
  const ticket = useRef(0);
  const consumed = useRef<Preset>(undefined);
  const read = useCallback(async () => {
    const mine = ++ticket.current;
    setLoading(true);
    try {
      const answer = await readState();
      if (mine === ticket.current) {
        setFound(answer);
        setReadAt(Date.now() / 1000);
        setProblem(undefined);
      }
      return answer;
    } catch (error) {
      if (mine === ticket.current) setProblem(asError(error));
      return null;
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, []);
  const runner = useRunner(activity, read);
  useStale(read);
  useEffect(() => {
    void read();
  }, [read]);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden && Date.now() - readAt * 1000 > FRESH_MILLISECONDS) void read();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [readAt, read]);
  useEffect(() => {
    if (!found || consumed.current === preset) return;
    consumed.current = preset;
    const wanted = readPreset(preset);
    if (!wanted.any || !found.remotes.length) return;
    setup(wanted.names, { text: wanted.destination, keeper: wanted.backend || "background", timeout: wanted.timeout });
  }, [found, preset]);

  // The setup for the named accounts. `given` is what a caller or a failed try brings: a folder, what keeps it running, read-only, a timeout.
  function setup(names: string[], given: Partial<SetupSeed>) {
    if (!found) return;
    const known = found.remotes.map(remote => remote.name);
    const mounted = found.remotes.filter(remote => remote.mounts.length > 0).map(remote => remote.name);
    const unknown = names.filter(name => !known.includes(name));
    const taken = names.filter(name => mounted.includes(name));
    openSetup({
      context,
      found,
      onMount: runner.mount,
      seed: {
        names,
        text: given.text ?? "",
        readOnly: given.readOnly ?? false,
        keeper: given.keeper ?? "background",
        timeout: given.timeout ?? null,
        notes: [
          unknown.length > 0 && `${listed(unknown.map(name => `“${name}”`))} ${unknown.length === 1 ? "is" : "are"} not among your cloud accounts.`,
          taken.length > 0 && `${listed(taken)} ${taken.length === 1 ? "is" : "are"} already mounted.`,
          given.keeper &&
            given.keeper !== "background" &&
            !found.needs.sessions.found.includes(given.keeper) &&
            `${given.keeper} is not installed here, so the mount would run in the background.`,
        ].filter((note): note is string => Boolean(note)),
      },
    });
  }

  const on: MountActions = {
    host: state.boot.host,
    // The file manager opens on the machine the server runs on, which is only the one in front of the person when the page is local.
    local: LOCAL_HOSTS.includes(location.hostname) && !state.boot.opened_from,
    mount: remote =>
      runner.mount({
        targets: [{ name: remote.name, place: remote.usual_place }],
        keeper: "background",
        readOnly: false,
        timeout: null,
        usual: true,
        folder: found!.default_root,
      }),
    setup(remote, choices) {
      const place = choices?.targets[0].place;
      setup(
        [remote.name],
        choices
          ? { text: place === remote.usual_place ? "" : shown(place!), readOnly: choices.readOnly, keeper: choices.keeper, timeout: choices.timeout }
          : {},
      );
    },
    retry: (_remote, choices) => runner.mount(choices),
    dismiss: remote => runner.dismiss(remote.name),
    unmount: (remote, mount) => runner.unmount(remote, mount),
    open: mount => runner.open(mount),
    session: (remote, mount) => runner.showSession(remote, mount),
    reveal: taskId => activity.reveal(taskId),
  };

  function accounts(found: Wire.MountState) {
    const showFilter = found.remotes.length >= FILTER_FROM;
    const term = showFilter ? search.trim().toLowerCase() : "";
    const block = blockOf(found);
    const isUp = (remote: Wire.CloudRemote) => remote.mounts.some(mount => mount.mounted);
    const matching = [...found.remotes]
      .sort((left, right) => Number(isUp(right)) - Number(isUp(left)))
      .filter(remote => `${remote.name} ${kindOf(remote).label}`.toLowerCase().includes(term));

    const up = found.remotes.filter(isUp).length;
    const free = found.remotes.filter(remote => !remote.mounts.length && !runner.progress.has(remote.name));
    return (
      <section className="cloud-mount-accounts">
        {sectionHead(
          "Your cloud storage",
          up > 0 && pill(`${up} mounted`, "good"),
          found.remotes.length - up > 0 && pill(`${found.remotes.length - up} not mounted`),
          <span className="spacer" />,
          showFilter && <Search label="Filter accounts" text={search} change={setSearch} />,
          free.length > 1 &&
            !blockOf(found) &&
            button({
              label: "Mount several",
              glyph: "layers",
              small: true,
              title: "Choose accounts, where they appear and how they are kept running",
              onclick: () => setup([], {}),
            }),
        )}
        <div className="cloud-mount-grid">
          {matching.length
            ? matching.map(remote => {
                const progress = runner.progress.get(remote.name);
                return (
                  <RemoteCard
                    key={remote.name}
                    remote={remote}
                    found={found}
                    pending={progress && "how" in progress ? progress : undefined}
                    failure={progress && "message" in progress ? progress : undefined}
                    block={block}
                    on={on}
                  />
                );
              })
            : notice({ glyph: "search", title: "No account matches", body: "Try another word: a name, or a service such as OneDrive." })}
        </div>
        <p className="cloud-mount-hint cloud-mount-source">
          <span>These are the accounts rclone knows, kept in {pathChip(found.config_path)}</span>
          <span>Add another in a terminal with {copyChip("rclone config")}</span>
        </p>
      </section>
    );
  }

  return (
    <div className={loading ? "cloud-mount loading" : "cloud-mount"}>
      <header className="view-head">
        <div className="view-title">
          {backLink(origin, origin === MACHINE_HASH ? "Machine" : "Back")}
          <h1>Mount cloud storage</h1>
          <p>Make a cloud account appear as a folder on this machine, so any program can open its files.</p>
        </div>
        <div className="view-actions">
          <span className="cloud-mount-stamp">{found && readAt ? `Read at ${formatClock(readAt)}` : ""}</span>
          {agentButton(activity, PLACE)}
          {button({
            label: "All options",
            glyph: "sliders",
            title: "The command's own form, with everything it can do",
            onclick: () => tools.open(PATH, { plain: true }),
          })}
          {button({ label: "Refresh", glyph: "refresh", disabled: loading, onclick: read })}
        </div>
      </header>
      <div className="cloud-mount-body">
        {problem ? (
          loadProblem(problem, { tools, retry: read })
        ) : !found ? (
          <>
            {skeleton(1, "row")}
            <div className="cloud-mount-grid">{skeleton(3, "card")}</div>
          </>
        ) : (
          <>
            {needsStrip(found)}
            {found.config === "unreadable"
              ? unreadableAccounts(found, { activity, retry: read })
              : found.remotes.length
                ? accounts(found)
                : noAccounts(found, { activity, reload: read })}
          </>
        )}
      </div>
    </div>
  );
}
