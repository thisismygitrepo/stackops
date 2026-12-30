import type { Activity } from "../../activity";
import { icon } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { editFile } from "../../space_kit";
import { button, copyChip } from "../../widgets";
import { PATH } from "./transfer_words";
import type { TransferFacts } from "./transfer_api";

const EXAMPLE = ["Host laptop", "    HostName 192.168.1.20", "    User alex"].join("\n");

// What stands in an end's place while this machine knows no other one: where machines come from, what an entry looks like, and the three
// ways to get one (an agent writes it, the person writes it, or an address is typed for this once).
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
          {agentButton(activity, {
            title: "Move files between machines",
            commands: [PATH],
            files: [{ label: "SSH settings", path: facts.settings_file }],
            about:
              "Copies a file or a folder between this machine and another one over SSH. The other machines offered are the Host entries of the SSH settings file, and it has none yet.",
            ideas: ["Add my other machine to my SSH settings. Its address is …"],
          })}
          {button({
            label: "Open the SSH settings",
            glyph: "pencil",
            small: true,
            title: "Opens the file in a text editor in the Activity panel, and makes it if it is not there",
            onclick: () => (leave(), editFile(activity, { title: "the SSH settings", kind: "file", path: facts.settings_file })),
          })}
          {copy}
        </div>
        <p className="cloud-transfer-none-once">For this once, press “Choose a machine” above and type the other machine as user@address.</p>
      </div>
    </div>
  );
}
