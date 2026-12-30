import { useMemo } from "react";
import { useProbe } from "../load";
import { lookAt } from "../../path_picker/api";
import { PathField } from "../../path_picker/field";
import { field, textBox } from "../../widgets";
import { joinLocal } from "./copy_words";

const TYPING_PAUSE_MILLISECONDS = 250;
export const badName = (name: string) => name === "" || /[\\/]/.test(name);

export function useLanding(folder: string, value: string, revision: number, active: boolean) {
  const typed = folder.trim();
  const name = value.trim();
  const query = useMemo(() => (active && typed ? { typed, name } : null), [typed, name, revision, active]);
  const result = useProbe(query, TYPING_PAUSE_MILLISECONDS, async ({ typed, name }, signal) => {
    const land = await lookAt(typed);
    const there = signal.aborted || badName(name) || land.kind === "file" || land.kind === "other" ? null : await lookAt(joinLocal(land.path, name));
    return { land, there };
  });
  const land = result?.error ? { kind: "failed" as const, message: result.error.message, path: typed } : (result?.data?.land ?? null);
  return { typed, name, land, there: result?.data?.there ?? null };
}

type Props = { folder: string; value: string; onFolder: (text: string) => void; onName: (text: string) => void };
export function Landing({ folder, value, onFolder, onName }: Props) {
  return (
    <>
      {field(
        "Folder it lands in",
        <PathField label="Folder it lands in" kind="folder" value={folder} purpose="cloud-copy-download" places start="~/" onInput={onFolder} />,
      )}
      {field(
        "Name it gets here",
        textBox(value, {
          placeholder: "The name it gets here",
          "aria-label": "Name it gets on this computer",
          onChange: event => onName(event.target.value),
        }),
      )}
    </>
  );
}
