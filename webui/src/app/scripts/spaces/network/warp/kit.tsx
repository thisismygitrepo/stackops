import { useMemo, useState } from "react";
import { useProbe } from "../../load";
import type { AppContext } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import "../../../../styles/network_tools.css";
import { icon } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
export type WarpCommand = {
  kind: "switch" | "exclude" | "connect";
  title: string;
  emoji: string;
  arguments: string[];
  interactive: boolean;
  tries?: number;
};
export type WarpActions = { tools: AppContext["tools"]; launch: (command: WarpCommand) => Promise<number | null> };
export type WarpRun = Pick<WarpCommand, "kind" | "tries"> & {
  phase: "running" | "done";
  id: string;
  before: Wire.PublicIpInfo | null;
  beforeStanding: string;
  exitCode?: number | null;
};

// What the two WARP cards share: where their routes are, their stylesheet, and a box for addresses that are checked as they are typed.
export const TOOLS_API = "/api/network/tools";
const CHECK_MILLISECONDS = 300;

// What each verdict of the server's check means, by what the addresses are for: to keep out of WARP, or to stop at when WARP gets one.
const VERDICTS: Record<"target" | "exclude", Partial<Record<Wire.AddressVerdict, (entry: Wire.CheckedAddress) => [string, string, string]>>> = {
  exclude: {
    new: () => ["good", "check", "will be kept out"],
    covered: ({ address, by }) => ["", "info", by === address ? "is on the list already" : `is kept out already, by ${by}`],
    repeated: () => ["", "info", "is typed twice"],
    range: () => ["bad", "alert", "is a range. The command takes single addresses only"],
    name: () => ["bad", "alert", "is a name. Type the address it leads to"],
    invalid: () => ["bad", "alert", "is not an address"],
  },
  target: {
    new: () => ["good", "check", "counts as reached"],
    repeated: () => ["", "info", "is typed twice"],
    private: () => ["bad", "alert", "is not an address the internet sees"],
    range: () => ["bad", "alert", "is a range. The command compares single addresses only"],
    name: () => ["bad", "alert", "is a name, not an address"],
    invalid: () => ["bad", "alert", "is not an address"],
  },
};

export function useAddressBox(purpose: "target" | "exclude", listed?: Wire.Exclusions) {
  const [text, set] = useState("");
  const body = useMemo(
    () => (text.trim() ? { text, purpose, listed: listed?.listed ? listed.entries.map(entry => entry.text) : [] } : null),
    [text, purpose, listed],
  );
  const checked = useProbe(body, CHECK_MILLISECONDS, (values, signal) =>
    request<Wire.AddressCheck>("POST", `${TOOLS_API}/warp/check`, values, signal),
  );
  const entries = checked?.data?.entries ?? [];
  const wrong = entries.filter(entry => !["new", "covered", "repeated"].includes(entry.verdict)).length + (checked?.error ? 1 : 0);
  const target = purpose === "target";
  function box(disabled: boolean) {
    return (
      <div className="network-warpbox">
        <textarea
          className="text-input network-warpbox-input"
          rows={2}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          placeholder={target ? "104.28.210.11, 104.28.212.40" : "203.0.113.7, 2001:db8::7"}
          disabled={disabled}
          autoFocus={target}
          value={text}
          onChange={e => set(e.target.value)}
        />
        <ul className="network-warpbox-words">
          {entries.map((entry, index) => {
            const [tone, glyph, text] = VERDICTS[purpose][entry.verdict]!(entry);
            return (
              <li key={index} className={tone}>
                {icon(glyph, 14)}
                <code>{entry.address || entry.typed}</code>
                <span>{text}</span>
              </li>
            );
          })}
        </ul>
        {checked?.error && (
          <p className="network-warpbox-note">
            {icon("alert", 14)}
            <span>The addresses could not be checked: {checked.error.message}</span>
          </p>
        )}
      </div>
    );
  }
  return { send: checked?.data?.send ?? [], wrong, pending: !!body && !checked, box, set };
}
