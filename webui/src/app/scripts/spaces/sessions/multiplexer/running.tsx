import { Fragment } from "react";
import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { avatar } from "../../../widgets";
import { plural } from "../../../words";

const FACES = 8;

// What is running in one multiplexer, as one line: a swatch for each of the first few sessions, the count, and their names.
// `info` is the server's answer, and nothing while that is still on its way.
export function runningLine(info?: W.RunningView) {
  if (!info)
    return (
      <div className="mux-running waiting">
        <i className="ring" />
        <span>Looking for sessions</span>
      </div>
    );
  if (info.count === null)
    return (
      <div className="mux-running unread" title={info.problem}>
        {icon("alert", 15)}
        <span>Its sessions could not be read</span>
        <small>{info.problem}</small>
      </div>
    );
  if (info.count === 0)
    return (
      <div className="mux-running idle">
        <i className="mux-dot" />
        <span>Nothing running</span>
      </div>
    );
  const hidden = info.count - Math.min(info.names.length, FACES);
  return (
    <div className="mux-running live" title={info.names.join(", ")}>
      <span className="mux-faces">
        {info.names.slice(0, FACES).map((name: string) => (
          <Fragment key={name}>{avatar(name, 14)}</Fragment>
        ))}
        {hidden > 0 && <b>{`+${hidden}`}</b>}
      </span>
      <strong>{`${plural(info.count, "session")} running`}</strong>
      <span className="mux-names">{info.names.join(", ")}</span>
    </div>
  );
}
