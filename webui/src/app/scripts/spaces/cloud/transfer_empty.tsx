import type { Activity } from "../../activity";
import { icon } from "../../../../scripts/dom";
import { editFile } from "../../space_kit";
import { button, copyChip } from "../../widgets";
import type { TransferFacts } from "./transfer_api";

const EXAMPLE = ["Host laptop", "    HostName 192.168.1.20", "    User alex"].join("\n");

// What stands in an end's place while this machine knows no other one: where machines come from, what an entry looks like, and the ways
// to get one (the person writes it, or an address is typed for this once). "Ask an agent" in the sheet's foot can write it too.
export function noMachinesNote({ activity, facts, leave }: { activity: Activity; facts: TransferFacts; leave: () => void }) {
  const copy = copyChip(EXAMPLE, "Copy the example");
  return (
    <div className="cloud-transfer-none">
      <span className="cloud-transfer-none-glyph">{icon("server", 22)}</span>
      <div className="cloud-transfer-none-text">
        <h3>This machine knows no other machine yet</h3>
        <p>{`Machines are listed from your SSH settings, the file ${facts.settings_file.replace(/^.*[\\/](\.ssh[\\/])/, "~/$1")}. Give the other machine a name there, with its address and the account to sign in as, and it shows up here.`}</p>
        <pre className="cloud-transfer-example">{EXAMPLE}</pre>
        <div className="cloud-transfer-none-actions">
          {button({
            label: "Open the SSH settings",
            glyph: "pencil",
            small: true,
            title: "Opens the file in a text editor in the Activity panel, and makes it if it is not there",
            onclick: () => (leave(), editFile(activity, { title: "the SSH settings", kind: "file", path: facts.settings_file })),
          })}
          {copy}
        </div>
        <p className="cloud-transfer-none-once">For one transfer, choose a machine above and type it as user@address.</p>
      </div>
    </div>
  );
}
