import type { AppContext, Preset } from "../../context";
import "../../../styles/machine_processes.css";
import { createProcessesPage } from "./processes/page";
import { PROCESSES_HASH } from "./processes/words";

// The Processes page, which stands in for the form of `utils machine kill-process`. It is made once, by whichever asks first: the Machine
// page showing it at its address, or a tool opening it with filters to start from.
let page: ReturnType<typeof createProcessesPage> | null = null;

export function createPart(context: AppContext) {
  page ??= createProcessesPage(context);
  return page;
}

export function open(context: AppContext, { preset }: { preset: Preset }) {
  createPart(context).applyPreset(preset);
  location.hash = PROCESSES_HASH;
}
