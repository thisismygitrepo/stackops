import { useEffect, useState } from "react";
import type { SettingsExample } from "../../../../api/contracts";
import type { AppContext } from "../../context";
import { toast } from "../../../../scripts/dom";
import { api, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { confirmAction, showSheet } from "../../overlays";
import { button, emojiTile, keyValue, notice, outputActions, pathChip, skeleton } from "../../widgets";
import { quietRun, readExample, reasonOf, type ListedFile } from "./model";
import { FILES } from "./words";

const EXAMPLES_FOLDER = ".stackops/examples";

// The example StackOps ships for one settings file, to read before anything is made from it. A copy with its schema can be saved into the
// working folder, which is what `devops config export-example` does; replacing copies that are already there asks first.
// `file` is the page's record of the real file, and `onCreate` makes that file from this example while there is none.
type Props = AppContext & { file: ListedFile; onCreate: (file: ListedFile) => void };

export function openExample(props: Props) {
  void showSheet({ label: "Example of " + FILES[props.file.id].title, wide: true }, close => <Example {...props} close={close} />);
}

function Example({ activity, tools, file, onCreate, close }: Props & { close: () => void }) {
  const words = FILES[file.id];
  const [data, setData] = useState<SettingsExample>();
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    readExample(file.kind).then(
      item => {
        if (active) setData(item);
      },
      error => {
        if (active) setProblem(reasonOf(error));
      },
    );
    return () => {
      active = false;
    };
  }, [file.kind]);
  const folder = `${state.settings.workingDirectory}/${EXAMPLES_FOLDER}`;
  async function saveCopy(example: SettingsExample) {
    if (saving) return;
    setSaving(true);
    try {
      // The folder's listing says whether copies are already there, so the question comes before the command refuses.
      const { entries } = await api.paths(`${EXAMPLES_FOLDER}/`, state.settings.workingDirectory);
      const there = [example.file_name, example.schema_name].filter(name => entries.includes(`${EXAMPLES_FOLDER}/${name}`));
      if (
        there.length > 0 &&
        !(await confirmAction({
          title: "Replace the copy that is there?",
          body: `${there.join(" and ")} ${there.length === 1 ? "is" : "are"} already in ${folder}. Saving again overwrites ${there.length === 1 ? "it" : "them"}.`,
          confirm: "Replace",
        }))
      )
        return;
      const went = await quietRun(activity, {
        title: `Save the ${words.title.toLowerCase()} example`,
        emoji: "📦",
        runArguments: ["devops", "config", "export-example", file.kind, ...(there.length > 0 ? ["--overwrite"] : [])],
      });
      if (went) toast(`Saved ${example.file_name} and ${example.schema_name} to ${folder}.`, "info");
    } catch (error) {
      toast(reasonOf(error));
    } finally {
      setSaving(false);
    }
  }

  const creatable = file.available && !file.exists && !file.blocked;
  return (
    <>
      <div className="sheet-body">
        <header className="tool-head">
          {emojiTile(words.emoji, file.id, 56)}
          <div>
            <span className="overline">Settings files</span>
            <h1>{words.title}: the example</h1>
            <p>What StackOps ships as a starting point. A new file of this kind starts out like this.</p>
          </div>
        </header>
        {data &&
          keyValue([
            ["A copy goes to", pathChip(folder + "/" + data.file_name)],
            ["With it", data.schema_name + ", the schema an editor checks the file against"],
          ])}
        <div className="settings-example-text">
          {problem ? (
            notice({ glyph: "alert", tone: "bad", title: "The example could not be read", body: problem })
          ) : data ? (
            <pre className="script-code">
              {data.text
                .replace(/\n$/, "")
                .split("\n")
                .map((line, i) => (
                  <span key={i}>{line}</span>
                ))}
            </pre>
          ) : (
            skeleton(5, "row")
          )}
        </div>
      </div>
      {data && (
        <div className="sheet-foot">
          {agentButton(
            activity,
            filePlace(
              { title: words.title, kind: file.kind, path: file.path },
              {
                notes: ["The page shows the example StackOps ships for this file; `stackops devops config export-example` writes it out."],
                ideas: [file.exists ? "Explain what each part of this file does" : "Create this file and set it up for me"],
              },
            ),
          )}
          {outputActions(() => data.text, data.file_name)}
          {button({
            label: "All options",
            tone: "ghost",
            title: "Only the file, only the schema, or over your real file",
            onclick: () => tools.open("devops config export-example", { plain: true, preset: { which: file.kind } }),
          })}
          <span className="spacer" />
          {button({
            label: "Save a copy in the working folder",
            glyph: "download",
            tone: creatable ? "plain" : "primary",
            disabled: saving,
            onclick: () => saveCopy(data),
          })}
          {creatable &&
            button({
              label: "Create my file from this",
              glyph: "plus",
              tone: "primary",
              onclick: () => {
                close();
                onCreate(file);
              },
            })}
        </div>
      )}
    </>
  );
}
