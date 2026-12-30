import { icon } from "../../scripts/dom";
import { notice } from "./widgets";

// How a command words a program it runs that is not on this machine: Python's own words for a file that is not there, with the program's name.
const MISSING_PROGRAM = /\[Errno 2\] No such file or directory: '([^'/\\]+)'/;

// For a panel's `explain` (live_panel.ts). A command that failed because the program it runs is not installed says how this machine stands,
// which is not a failure of the page: the answer is a notice that names the program and leads to it on the Apps page, or null for any other
// failure. `what` is a sentence on what the program is needed for, `instead` the other way on that the view offers.
export function missingProgram(error: Error, what: string, instead = "choose another program under Options") {
  const name = MISSING_PROGRAM.exec(error.message)?.[1];
  if (!name) return null;
  return notice({
    glyph: "download",
    title: `${name} is not installed`,
    body: `${what} Install ${name}, or ${instead}.`,
    action: (
      <a className="btn primary" href={`#/apps/${encodeURIComponent(name)}`}>
        {icon("download", 16)}
        <span>{`Install ${name}`}</span>
      </a>
    ),
  });
}
