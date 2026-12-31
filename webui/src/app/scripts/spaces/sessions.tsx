import { useMemo, useState } from "react";
import "../../styles/sessions.css";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import { pageLoaders } from "../features";
import { Parts, type PageProps } from "../Panel";
import { SavedLayouts, type Running } from "./sessions/saved_layouts";
import { TerminalSetup } from "./sessions/terminal_setup";
import { RunningSessions } from "./sessions_running";

const loaders = pageLoaders("sessions");

// What is running comes first, since getting back into it is what the page is opened for most; a layout whose session is running leads
// back into it too, which is why the two lists share what the first one read.
function Overview({ context }: Pick<PageProps, "context">) {
  const { activity, tools } = context;
  const [running, setRunning] = useState<Running>();
  const ask = useMemo(() => agentButton(activity, PLACES.sessions), [activity]);
  return (
    <div>
      <header className="view-head">
        <div className="view-title">
          <h1>Sessions</h1>
          <p>Get back into what is running in your terminal, or start a saved layout.</p>
        </div>
        <div className="view-actions">{ask}</div>
      </header>
      <RunningSessions activity={activity} onRunning={setRunning} />
      <SavedLayouts context={context} running={running} />
      <TerminalSetup tools={tools} />
    </div>
  );
}

export function Sessions(props: PageProps) {
  return (
    <Parts {...props} loaders={loaders}>
      <Overview context={props.context} />
    </Parts>
  );
}
