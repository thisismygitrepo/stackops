import type { Preset } from "../../context";
import { useState, useEffect, useMemo, useRef } from "react";
import { useResource, useStale } from "../../hooks";
import type { PageProps } from "../../Panel";
import { useLifetime } from "../../use_read";
import type * as W from "../../../../api/contracts";
import { formatClock, tildify } from "../../../../scripts/dom";
import { asError, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { confirmAction } from "../../overlays";
import { button, notice, skeleton } from "../../widgets";
import { lookInside, readImportState } from "./api";
import { idleCard, ListingCard } from "./import_listing";
import { importBanner, runImport, type ImportRun } from "./import_run";
import { SourceCard, sourceOf, problems, type ImportChoice } from "./import_source";
import { everyOption, partHead, route, useTask } from "./kit";
import { IMPORT_HASH, IMPORT_PATH, count, lossOf } from "./words";

const { open, usePreset } = route(IMPORT_HASH);
export { open };

export function Page({ context: { activity, tools } }: PageProps) {
  const asked = usePreset();
  const signal = useLifetime();
  const task = useTask(activity);
  const { value: machine, error, loading, reload } = useResource(readImportState);
  const readAt = useMemo(() => machine && formatClock(Date.now() / 1000), [machine]);
  const [values, setValues] = useState<ImportChoice>({ from: "file", source: "", address: "", remote: "", password: "", busy: false });
  const [selected, select] = useState(false);
  const choice = !selected && machine?.archives.length ? { ...values, source: machine.archives[0].path } : values;
  const [listing, setListing] = useState<W.ArchiveListing>();
  const [lookProblem, say] = useState("");
  const [looking, inspect] = useState(false);
  const [run, setRun] = useState<ImportRun>();
  const active = useRef<AbortController>(null);
  const lookedAt = sourceOf(choice);
  useStale(() => {
    if (!choice.busy) void reload();
  });
  useEffect(() => () => active.current?.abort(), []);
  function update(patch: Partial<ImportChoice>) {
    active.current?.abort();
    setListing(undefined);
    say("");
    inspect(false);
    if (patch.source !== undefined || choice.source) select(true);
    setValues({ ...choice, ...patch });
  }
  useEffect(() => {
    if (!asked) return;
    const url = asked.url?.trim();
    const network = url && /^https?:\/\//.test(url);
    update({
      from: url ? (network ? "address" : "file") : asked.ssh || asked.remote ? "ssh" : "file",
      ...(url && !network && { source: url }),
      address: network ? url : "",
      remote: asked.remote ?? "",
    });
  }, [asked]);
  const preset = (): Preset => (choice.from === "ssh" ? { ssh: "on", remote: choice.remote.trim() } : lookedAt ? { url: lookedAt } : {});

  async function look() {
    if (!machine || choice.busy || problems(machine, choice).length) return;
    active.current?.abort();
    const controller = (active.current = new AbortController());
    if (choice.from === "file") {
      setValues(choice);
      select(true);
    }
    inspect(true);
    say("");
    setListing(undefined);
    try {
      const found = await lookInside(lookedAt, choice.password, controller.signal);
      if (!controller.signal.aborted) setListing(found);
    } catch (err) {
      if (!controller.signal.aborted) say(asError(err).message);
    } finally {
      if (!controller.signal.aborted) inspect(false);
    }
  }
  async function bring({ source, password, remote }: { source: string; password: string | null; remote: string }) {
    if (signal().aborted) return;
    setValues(previous => ({ ...previous, busy: true }));
    try {
      await runImport({
        activity,
        source,
        password,
        remote,
        signal: signal(),
        read: async () => (await reload()) ?? null,
        onPhase(next) {
          task.update(next.phase === "done" ? null : next.id);
          setValues(previous => ({ ...previous, password: "" }));
          if (next.phase === "done") setListing(undefined);
          setRun({ ...next });
        },
      });
    } finally {
      setValues(previous => ({ ...previous, busy: false }));
    }
  }

  async function apply() {
    if (!machine || choice.busy || !listing) return;
    const lost = listing.counts.removed + listing.counts.replaced;
    const sure =
      !listing.folder_exists ||
      (await confirmAction({
        title: "Replace your dotfiles folder?",
        confirm: "Replace the folder",
        tone: lost > 0 ? "danger" : "primary",
        body: `Everything in ${tildify(machine.folder, state.boot.home)} is removed and the archive's files take its place. ${lost > 0 ? `${lossOf(listing.counts)}. ` : "Every file here is in the archive unchanged. "}This cannot be undone from here.`,
      }));
    if (sure) bring({ source: lookedAt, password: choice.password, remote: "" });
  }

  async function copyOver() {
    if (!machine || choice.busy || problems(machine, choice).length > 0) return;
    const remote = choice.remote.trim();
    const here = machine.exists && machine.files > 0;
    const sure = await confirmAction({
      title: `Copy the dotfiles folder from ${remote}?`,
      confirm: "Copy it over",
      tone: here ? "danger" : "primary",
      body: here
        ? `This machine's dotfiles folder holds ${count(machine.files, "file", "files")}. The other machine's folder is copied over it, and the page cannot show first what that changes.`
        : "This machine has no dotfiles yet. The other machine's folder becomes this one's.",
    });
    if (sure) bring({ source: "", password: null, remote });
  }

  return (
    <div ref={task.element} className="dotfiles-part">
      {partHead({
        title: "Bring settings from another machine",
        lede: "Open an archive made on the other machine, see what it would change here, then put it in place.",
        actions: [
          <span className="dotfiles-stamp">{readAt && "Read at " + readAt}</span>,
          agentButton(activity, { commands: [IMPORT_PATH] }),
          everyOption(tools, IMPORT_PATH, preset),
          button({ label: "Refresh", glyph: "refresh", onclick: reload, disabled: loading || choice.busy }),
        ],
      })}
      {run && importBanner({ run, tools, onReveal: () => activity.reveal(run.id), onDismiss: () => setRun(undefined) })}
      {error ? (
        notice({
          glyph: "alert",
          tone: "bad",
          title: "This machine could not be read",
          body: error,
          action: button({ label: "Try again", glyph: "refresh", small: true, onclick: reload }),
        })
      ) : !machine ? (
        skeleton(4, "row")
      ) : (
        <div className="dotfiles-columns">
          <div className="dotfiles-main">
            {listing ? (
              <ListingCard listing={listing} source={tildify(lookedAt, state.boot.home)} busy={choice.busy} onApply={apply} />
            ) : (
              idleCard({ machine, looking, problem: lookProblem })
            )}
          </div>
          <SourceCard machine={machine} choice={choice} tools={tools} update={update} onLook={look} onCopy={copyOver} onReceived={reload} />
        </div>
      )}
    </div>
  );
}
