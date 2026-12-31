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
import { backLink, refreshButton } from "../../space_kit";
import { skeleton } from "../../widgets";
import { failureNotice } from "./failure";
import { openNewRoutine } from "./routines/new_routine";
import { Registered } from "./routines/registered";
import { Standing } from "./routines/standing";
import { COMMANDS, ROUTINES_HASH, START_COMMAND, STATUS_ARGUMENTS } from "./routines/words";
import { open as openStartup } from "./autostart";

const arrival = toolArrival(ROUTINES_HASH);
export const open = arrival.open;

async function readRoutines() {
  const { json } = await query<Wire.RoutinesStanding>(STATUS_ARGUMENTS, true);
  if (!json?.workflow_folder) throw new Error("StackOps did not say how routines stand.");
  return json;
}

export function Page({ context }: PageProps) {
  const { activity } = context;
  const incoming = arrival.useArrival();
  const consumed = useRef<typeof incoming>(undefined);
  const { data: standing, refresh, error } = usePageRead(readRoutines);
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
    <div className="machine-routines">
      <header className="view-head">
        <div className="view-title">
          {backLink("#/machine", "Machine")}
          <h1>Routines</h1>
          <p>Your saved prompts, scripts and layouts, run on a schedule by a program called Dagu.</p>
        </div>
        <div className="view-actions">
          {agentButton(activity, { commands: COMMANDS, ideas: ["Why did my routine not run?", "Add a routine that …"] })}
          {refreshButton(refresh)}
          {ready && (
            <Button glyph="plus" primary disabled={adding} onClick={add}>
              New routine
            </Button>
          )}
        </div>
      </header>
      {error ? (
        failureNotice({
          title: "Routines could not be read",
          plain: "StackOps could not find out how routines are set up on this machine. Nothing was changed.",
          error: error.message,
          retry: refresh,
        })
      ) : standing ? (
        <div className="routines-body">
          <Standing
            activity={activity}
            standing={standing}
            onStartup={() => openStartup(context, { preset: { add_entry: "true", add_command: START_COMMAND } })}
          />
          {written && (
            <p className="routines-said" role="status">
              The routine {written} is created. It runs when its time comes, as long as Dagu is running.
            </p>
          )}
          <Registered activity={activity} standing={standing} onNew={add} />
        </div>
      ) : (
        <div className="routines-waiting">{skeleton(4, "row")}</div>
      )}
    </div>
  );
}
