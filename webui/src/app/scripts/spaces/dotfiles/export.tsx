import { useState, useEffect, useMemo } from "react";
import { formatClock } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { query } from "../../data";
import { useResource, useStale } from "../../hooks";
import type { PageProps } from "../../Panel";
import { useLifetime, useLookup } from "../../use_read";
import { button, notice, skeleton } from "../../widgets";
import { readExportPlan, checkExportPlace } from "./api";
import { contentsCard, type ExportStatus } from "./export_contents";
import { PlanCard, blockOf, PLACE_CHECK_MILLISECONDS, type ExportChoice } from "./export_plan";
import { runExport, type ExportRun } from "./export_run";
import { exportBanner, stepsCard } from "./export_steps";
import { everyOption, partHead, route, useTask } from "./kit";
import { EXPORT_HASH, EXPORT_PATH } from "./words";

const STATUS_ARGUMENTS = ["devops", "config", "dotfiles", "status", "--json"];
const { open, usePreset } = route(EXPORT_HASH);
export { open };

export function Page({ context: { activity, tools } }: PageProps) {
  const asked = usePreset();
  const signal = useLifetime();
  const task = useTask(activity);
  const [run, setRun] = useState<ExportRun>();
  const [values, setValues] = useState<ExportChoice>({
    way: "file",
    remote: "",
    password: "",
    again: "",
    elsewhere: false,
    output: "",
    place: null,
    busy: false,
  });
  const update = (patch: Partial<ExportChoice>) => setValues(previous => ({ ...previous, ...patch }));
  const { value: plan, error, loading, reload } = useResource(readExportPlan);
  const readAt = useMemo(() => plan && formatClock(Date.now() / 1000), [plan]);
  const [status, setStatus] = useState<ExportStatus | null>(null);
  const checked = useLookup(values.elsewhere ? values.output.trim() : "", checkExportPlace, PLACE_CHECK_MILLISECONDS);
  const choice: ExportChoice = {
    ...values,
    place: checked.data ?? null,
    way: plan && !values.busy && blockOf(values.way, plan) ? "file" : values.way,
  };
  useStale(() => {
    if (!values.busy) void reload();
  });
  useEffect(() => {
    if (!asked) return;
    update({
      way: asked.ssh || asked.remote ? "ssh" : asked.serve ? "share" : "file",
      remote: asked.remote ?? "",
      output: asked.output ?? "",
      elsewhere: !!asked.output?.trim(),
    });
  }, [asked]);
  useEffect(() => {
    if (!plan) return;
    let live = true;
    query<ExportStatus>(STATUS_ARGUMENTS).then(
      answer => {
        if (live && answer.json) setStatus(answer.json);
      },
      () => {
        if (live) setStatus(null);
      },
    );
    return () => {
      live = false;
    };
  }, [plan]);
  const contents = useMemo(() => plan && contentsCard({ plan, status, tools }), [plan, status, tools]);
  const preset = () => ({
    ...(choice.way === "share" && { serve: "on" }),
    ...(choice.way === "ssh" && { ssh: "on", remote: choice.remote.trim() }),
    ...(choice.elsewhere && choice.output.trim() && { output: choice.output.trim() }),
  });
  async function make() {
    if (!plan || choice.busy) return;
    update({ busy: true });
    try {
      await runExport({
        activity,
        plan,
        choice,
        signal: signal(),
        read: async () => (await reload()) ?? null,
        onPhase(next) {
          task.update(next.phase === "done" ? null : next.id);
          update({ password: "", again: "" });
          setRun({ ...next });
        },
      });
    } finally {
      update({ busy: false });
    }
  }
  const nothing = !plan?.exists || !plan.files;
  return (
    <div ref={task.element} className="dotfiles-part">
      {partHead({
        title: "Move to a new machine",
        lede: "Pack your dotfiles folder into one protected archive and get it to the other machine.",
        actions: [
          <span className="dotfiles-stamp">{readAt && "Read at " + readAt}</span>,
          agentButton(activity, { commands: [EXPORT_PATH] }),
          everyOption(tools, EXPORT_PATH, preset),
          button({ label: "Refresh", glyph: "refresh", onclick: reload, disabled: loading || choice.busy }),
        ],
      })}
      {run && plan && exportBanner({ run, plan, onReveal: () => activity.reveal(run.id), onStop: run.stop, onDismiss: () => setRun(undefined) })}
      {error ? (
        notice({
          glyph: "alert",
          tone: "bad",
          title: "This machine's dotfiles could not be read",
          body: error,
          action: button({ label: "Try again", glyph: "refresh", small: true, onclick: reload }),
        })
      ) : !plan ? (
        skeleton(4, "row")
      ) : (
        <div className={"dotfiles-columns" + (nothing ? " solo" : "")}>
          <div className="dotfiles-main">
            {contents}
            {!nothing && stepsCard({ plan, choice })}
          </div>
          {!nothing && <PlanCard choice={choice} plan={plan} tools={tools} update={update} onGo={make} failure={checked.error?.message} />}
        </div>
      )}
    </div>
  );
}
