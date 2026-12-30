import "./scripts/theme";
import { createRoot } from "react-dom/client";
import { toast } from "./scripts/dom";
import { api, initState } from "./scripts/state";

const root = createRoot(document.getElementById("app")!);
const failure = (reason: unknown) => reason instanceof Error ? reason.message : String(reason);

async function start() {
  const [boot, { App, createContext }] = await Promise.all([api.bootstrap(), import("./app/scripts/main")]);
  initState(boot);
  const context = createContext();
  window.addEventListener("unhandledrejection", event => toast(failure(event.reason)));
  root.render(<App context={context} />);
}

start().catch(error => root.render(<p className="boot-note failed">StackOps could not start. {failure(error)}</p>));
