import "../../../styles/machine_processes.css";
import { toolArrival } from "../arrival";
import type { PageProps } from "../../Panel";
import { Processes } from "./processes/page";
import { PROCESSES_HASH } from "./processes/words";

const arrival = toolArrival(PROCESSES_HASH);
export const open = arrival.open;
export function Page({ context }: PageProps) {
  return <Processes context={context} preset={arrival.useArrival()?.preset} />;
}
