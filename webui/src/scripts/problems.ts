// What went wrong, said for the person looking at the page. A failure often arrives as the words of the program that failed: a Python
// exception, a command line, a status code. `text` says what did not work in plain words; `detail` keeps the original for the "Details"
// fold, and is empty when the original was already written for people.
export type Problem = { text: string; detail: string };

const LONGEST_FIRST_LINE = 220;
const programOf = (command: string) => /^\[?\s*['"]?([^'",\s\]]+)/.exec(command)?.[1].split(/[\\/]/).at(-1) ?? "A program";

const RULES: [RegExp, (found: RegExpExecArray) => string][] = [
  [/dynamically imported module|Importing a module script failed|Unable to preload CSS/i, () => "Part of the app could not be loaded. The server was updated or stopped while this tab was open: reload the page."],
  [/\[Errno 2\] No such file or directory: '([^'/\\]+)'/, ([, name]) => `This needs the program “${name}”, which is not installed on this machine.`],
  [/\[Errno 2\] No such file or directory: '([^']+)'/, ([, path]) => `A file or folder this needs is not there: ${path}`],
  [/Command '(.+?)' timed out after/s, ([, command]) => `“${programOf(command)}” took too long and was stopped.`],
  [/Command '(.+?)' returned non-zero exit status (-?\d+)/s, ([, command, code]) => `“${programOf(command)}” stopped with an error (code ${code}).`],
  [/Command '(.+?)' died with/s, ([, command]) => `“${programOf(command)}” was stopped before it finished.`],
  [/\[Errno 13\]|\bPermissionError\b/, () => "This machine did not allow it: permission was denied."],
  [/\[Errno (61|111)\]|\bConnectionRefusedError\b/, () => "Nothing answered at the other end."],
  [/\bgaierror\b|nodename nor servname|Name or service not known|Temporary failure in name resolution/, () => "The address could not be found. Check the network connection."],
  [/\b(TimeoutExpired|TimeoutError)\b/, () => "This took too long and was stopped."],
  [/\bJSONDecodeError\b|Expecting value: line \d+ column/, () => "What came back could not be read."],
  [/^(GET|POST|PUT|DELETE) \/api\/\S+ failed with status 404\.?$/, () => "The server does not know this request. It may be older than this page: restart it and try again."],
  [/^(GET|POST|PUT|DELETE) \/api\/\S+ failed with status \d+\.?$/, () => "The server ran into a problem answering this."],
  [/^It stopped with code -?\d+\.?$/, () => "It stopped with an error and did not say why."],
  [/Traceback \(most recent call last\)/, () => "It stopped with an error."],
];
// `ValueError: the cloud has no such folder` keeps what was said and drops the name of the exception.
const EXCEPTION_NAME = /^(?:[\w.]+\.)?[A-Z]\w*(?:Error|Exception|Exit|Interrupt):\s+(?=\S)/;

export function plainProblem(raw: string): Problem {
  const said = raw.trim();
  for (const [pattern, words] of RULES) {
    const found = pattern.exec(said);
    if (found) return { text: words(found), detail: said };
  }
  const named = EXCEPTION_NAME.exec(said);
  if (named) {
    const rest = said.slice(named[0].length);
    return { text: rest.charAt(0).toUpperCase() + rest.slice(1), detail: said };
  }
  // One line is taken as written for people and shown whole. Several lines are what a program printed: the first says it, the rest is detail.
  if (!said.includes("\n")) return { text: said, detail: "" };
  const first = said.split("\n", 1)[0].trim();
  return { text: first.length > LONGEST_FIRST_LINE ? first.slice(0, LONGEST_FIRST_LINE).trimEnd() + "…" : first, detail: said };
}
