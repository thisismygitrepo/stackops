import "../../../styles/machine_windows.css";
import { toolArrival } from "../arrival";
import { WINDOWS_HASH } from "./windows/words";
import { WindowsPage } from "./windows/page";
import type { PageProps } from "../../Panel";

const arrival = toolArrival(WINDOWS_HASH);
export const open = arrival.open;

export function Page({ context }: PageProps) {
  const incoming = arrival.useArrival();
  return <WindowsPage key={incoming?.preset.title} context={context} title={incoming?.preset.title ?? ""} />;
}
