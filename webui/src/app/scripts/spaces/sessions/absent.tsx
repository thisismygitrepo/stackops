import { useState } from "react";
import { recall, remember } from "../../memory";

// What is not installed on this machine stays off a page until it is asked for. This is the asking: a small switch that says how many
// entries it would add, remembered for the page under `id`. `what` finishes its hint, as in "the multiplexers that are".
export function useAbsent(id: string) {
  const [all, setAll] = useState(() => recall(id).get("all") === "on");
  const toggle = () => {
    remember(id, new Map(all ? [] : [["all", "on"]]));
    setAll(!all);
  };
  const control = (count: number, what: string) =>
    count > 0 && (
      <button className="mini-toggle" type="button" role="switch" aria-checked={all} title={`Also show ${what} not installed here`} onClick={toggle}>
        <i className="switch" />
        <span>Include {count} not installed</span>
      </button>
    );
  return { all, control };
}
