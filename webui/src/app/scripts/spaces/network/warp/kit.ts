import type { AppContext } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import "../../../../styles/network_tools.css";
import { debounce, h, icon } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
export type WarpCommand = { kind: "switch" | "exclude" | "connect"; title: string; emoji: string; arguments: string[]; interactive: boolean; tries?: number };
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

// A box for one or more addresses, with a line under it for each one typed. The server checks them with the parser the commands use, so
// what the page lets through is what the command accepts. `listed` gives what WARP keeps out already, for the box that adds to that list.
// `read()` is `{ send, wrong, pending }`: the addresses that go to the command, how many typed words are not usable, and whether an
// answer is still on its way.
export function createAddressBox({ purpose, label, placeholder, rows, listed, onChange }: { purpose: "target" | "exclude"; label: string; placeholder: string; rows: number; listed: () => string[]; onChange: () => void }) {
  let checked: (Wire.AddressCheck & { failed?: string }) | null = null;
  let ticket = 0;
  const input = h("textarea", { class: "text-input network-warpbox-input", rows: String(rows), spellcheck: "false", autocomplete: "off", autocapitalize: "off", placeholder, "aria-label": label, oninput: () => changed() });
  const words = h("ul", { class: "network-warpbox-words" });
  const note = h("p", { class: "network-warpbox-note", hidden: true });

  function paint() {
    const entries = checked?.entries ?? [];
    words.replaceChildren(
      ...entries.map((entry) => {
        const [tone, glyph, text] = VERDICTS[purpose][entry.verdict]!(entry);
        return h("li", { class: tone }, icon(glyph, 14), h("code", { text: entry.address || entry.typed }), h("span", { text }));
      }),
    );
    note.hidden = !checked?.failed;
    if (checked?.failed) note.replaceChildren(icon("alert", 14), h("span", { text: `The addresses could not be checked: ${checked.failed}` }));
    onChange();
  }

  const check = debounce(async () => {
    const mine = (ticket += 1);
    const text = input.value;
    const answer = await request<Wire.AddressCheck>("POST", `${TOOLS_API}/warp/check`, { text, purpose, listed: listed() }).catch((error) => ({ entries: [], send: [], failed: error.message }));
    if (mine !== ticket) return;
    checked = answer;
    paint();
  }, CHECK_MILLISECONDS);

  function changed() {
    ticket += 1;
    checked = null;
    if (input.value.trim() === "") {
      checked = { entries: [], send: [] };
      return paint();
    }
    onChange();
    check();
  }

  return {
    element: h("div", { class: "network-warpbox" }, input, words, note),
    input,
    read: () => ({ send: checked?.send ?? [], wrong: (checked?.entries ?? []).filter((entry) => !["new", "covered", "repeated"].includes(entry.verdict)).length + (checked?.failed ? 1 : 0), pending: checked === null }),
    set(text: string) {
      input.value = text;
      changed();
    },
    // Asked again when what the check depends on has changed: the list WARP keeps out.
    recheck: () => input.value.trim() !== "" && check(),
  };
}
