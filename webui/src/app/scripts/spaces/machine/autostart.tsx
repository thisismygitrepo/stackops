import { toolArrival } from "../arrival";
import type { PageProps } from "../../Panel";
import "../../../styles/machine_autostart.css";
import { StartupPage } from "./autostart/page";
import { AUTOSTART_HASH } from "./autostart/words";

const arrival = toolArrival(AUTOSTART_HASH);
export const open = arrival.open;

export function Page({ context }: PageProps) {
  return <StartupPage context={context} incoming={arrival.useArrival()?.preset} />;
}
