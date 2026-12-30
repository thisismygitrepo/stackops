import type { LinkRefusal, MachineRow, MachineStep } from "../../api/contracts";
import { request } from "../../scripts/state";
import type { Activity } from "./activity";
import type { MachinePopup } from "./other_machines";

export const STEPS = {
  install: { label: "Install StackOps", glyph: "download", title: "Installs uv where it is missing and StackOps with it, over SSH, then opens the machine", note: "Installing StackOps there over SSH, then opening it. This can take a few minutes…" },
  update: { label: "Update StackOps", glyph: "refresh", title: "Runs devops self update there over SSH, then opens the machine", note: "Updating StackOps there over SSH, then opening it. This can take a few minutes…" },
} satisfies Record<MachineStep, { label: string; glyph: string; title: string; note: string }>;

type Connected = { address: string };
type SignIn = Connected | { arguments: string[] };
type Progress = (text: string) => void;

export function offer(error: unknown): LinkRefusal["offer"] {
  if (!(error instanceof Error && "payload" in error)) return null;
  const payload = error.payload;
  if (!payload || typeof payload !== "object" || !("offer" in payload)) return null;
  const { offer } = payload;
  return offer === "sign_in" || offer === "install" || offer === "update" ? offer : null;
}

async function signIn(name: string, activity: Activity, popup: MachinePopup, progress: Progress): Promise<Connected> {
  for (let round = 1; ; round++) {
    const prepared = await request<SignIn>("POST", "/api/other-machines/sign-in", { name });
    if ("address" in prepared) return prepared;
    progress(`${name} asks a question at sign-in. Answer it in the activity panel.`);
    const task = await activity.start({ title: `Sign in to ${name}`, emoji: "🔑", arguments: prepared.arguments, interactive: true, reveal: true });
    popup.close();
    try {
      return await request<Connected>("POST", "/api/other-machines/adopt", { name, run_id: task.id });
    } catch (error) {
      if (offer(error) !== "sign_in" || round >= 3) throw error;
    }
  }
}

export async function connect(machine: MachineRow, step: MachineStep | null, activity: Activity, popup: MachinePopup, progress: Progress) {
  const { name, link } = machine;
  progress(step ? STEPS[step].note : link ? "Connecting over SSH…" : "Signing in over SSH and finding or starting StackOps there…");
  const asks = machine.asks || (link?.terminal && link.state !== "connected");
  if (!step && asks) return signIn(name, activity, popup, progress);
  try {
    return await request<Connected>("POST", `/api/other-machines/${step ?? "connect"}`, { name });
  } catch (error) {
    if (offer(error) !== "sign_in") throw error;
    return signIn(name, activity, popup, progress);
  }
}
