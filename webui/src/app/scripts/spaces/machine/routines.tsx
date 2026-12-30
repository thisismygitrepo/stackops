import type * as Wire from "../../../../api/contracts";
import type { PageProps } from "../../Panel";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../controls";
import { usePageRead } from "../read";
import { toolArrival } from "../arrival";
import "../../../styles/machine_routines.css";
import { toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { query } from "../../data";
import { backLink } from "../../space_kit";
import { button, notice, skeleton } from "../../widgets";
import { openNewRoutine } from "./routines/new_routine";
import { Registered } from "./routines/registered";
import { Standing } from "./routines/standing";
import { COMMANDS, ROUTINES_HASH, STATUS_ARGUMENTS } from "./routines/words";

const arrival = toolArrival(ROUTINES_HASH);
export const open = arrival.open;

async function readRoutines() {
  const { json } = await query<Wire.RoutinesStanding>(STATUS_ARGUMENTS, true);
  if (!json?.workflow_folder) throw new Error("StackOps did not say how routines stand.");
  return json;
}

export function Page({ context: { activity } }: PageProps) {
  const incoming = arrival.useArrival();
  const consumed = useRef<typeof incoming>(undefined);
  const { data: standing, loading, refresh, error } = usePageRead(readRoutines);
  const [written, setWritten] = useState("");
  const [adding, setAdding] = useState(false);
  const ready = standing && standing.dagu !== null && ["linked", "local"].includes(standing.folder);
  function add() {
    if (!ready || !standing || adding) return;
    setAdding(true);
    openNewRoutine({ standing, onWritten: setWritten })
      .catch((error: unknown) => toast(error instanceof Error ? error.message : String(error)))
      .finally(() => setAdding(false));
  }
  useEffect(() => {
    if (ready && incoming?.preset.new_routine && consumed.current !== incoming) {
      consumed.current = incoming;
      add();
    }
  }, [ready, incoming]);
  return (
    <div className={loading ? "machine-routines loading" : "machine-routines"}>
      <header className="view-head">
        <div className="view-title">
          {backLink("#/machine", "Machine")}
          <h1>Routines</h1>
          <p>
            Your saved prompts, scripts and layouts, run on a schedule. Dagu runs them. This page sets it up, shows what is registered and writes new
            ones.
          </p>
        </div>
        <div className="view-actions">
          {agentButton(activity, { commands: COMMANDS, ideas: ["Why did my routine not run?", "Add a routine that …"] })}
          <Button glyph="refresh" title="Read how routines stand again" disabled={loading} onClick={refresh}>
            Read again
          </Button>
          {ready && (
            <Button glyph="plus" primary disabled={adding} onClick={add}>
              New routine
            </Button>
          )}
        </div>
      </header>
      {error ? (
        notice({
          glyph: "alert",
          tone: "bad",
          title: "Routines could not be read",
          body: error.message,
          action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }),
        })
      ) : standing ? (
        <div className="routines-body">
          <Standing activity={activity} standing={standing} />
          {written && (
            <p className="routines-said" role="status">
              The routine {written} is written. Dagu runs it when its time comes, while Dagu is running.
            </p>
          )}
          <Registered activity={activity} standing={standing} onNew={add} />
        </div>
      ) : (
        <div className="routines-waiting">
          <div className="routines-standing">{skeleton(4, "card")}</div>
          {skeleton(3, "row")}
        </div>
      )}
    </div>
  );
}
