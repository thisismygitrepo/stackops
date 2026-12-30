const OPTIONS_KEY = "stackops-webui-options";
const RECENT_KEY = "stackops-webui-recent";
const RECENT_LIMIT = 6;
// A bearer token or password typed into a read-only view stays out of the browser's storage.
const SECRET_NAME = /key|token|password|pwd|secret/i;

const readOptions = <Value>(): Record<string, Record<string, Value>> => JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? "{}");

// What a read-only view was last set to, by parameter name. Design choice: tools that change things never call this, so no destructive form opens pre-filled.
export const recall = <Value = string>(id: string) => new Map(Object.entries(readOptions<Value>()[id] ?? {}));

export function remember<Value>(id: string, values: ReadonlyMap<string, Value>) {
  const options = readOptions<Value>();
  const kept = [...values].filter(([name]) => !SECRET_NAME.test(name));
  if (kept.length > 0) options[id] = Object.fromEntries(kept);
  else delete options[id];
  localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
}

// The last few tools opened, newest first; ⌘K lists them.
export const recentTools = (): string[] => JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");

export function noteOpened(path: string) {
  const earlier = recentTools();
  localStorage.setItem(RECENT_KEY, JSON.stringify([path, ...earlier.filter((item) => item !== path)].slice(0, RECENT_LIMIT)));
}
