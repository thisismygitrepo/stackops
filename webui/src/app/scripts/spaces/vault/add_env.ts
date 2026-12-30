export type EnvPairs = ReturnType<typeof parseEnv>["pairs"];
const ASSIGNMENT = /^\s*(?:export\s+|set\s+|\$env:)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;
const ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", '"': '"', "\\": "\\", $: "$" };

// Reads the lines of a `.env` file, or the `export NAME=value` lines of a shell profile, into names and values. Blank lines and comments are
// passed over. A value in quotes may run over several lines, as a private key does; in double quotes `\n` and the like are read as a shell
// reads them. A name given twice keeps its last value. `skipped` holds the numbers of the lines that were not understood: only the numbers,
// since what such a line holds may be a secret.
export function parseEnv(text: string) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const found = new Map<string, string>();
  const skipped = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === "" || line.trim().startsWith("#")) continue;
    const match = ASSIGNMENT.exec(line);
    if (!match) {
      skipped.push(index + 1);
      continue;
    }
    const [, name, rest] = match;
    const quote = rest[0] === '"' || rest[0] === "'" ? rest[0] : null;
    if (!quote) {
      // What follows a space and a hash is a comment; a trailing semicolon is how PowerShell and some profiles end a line.
      found.set(name, rest.replace(/\s+#.*$/, "").replace(/;\s*$/, "").trim());
      continue;
    }
    let body = rest.slice(1);
    let close = closing(body, quote);
    let last = index;
    while (close < 0 && last + 1 < lines.length) {
      last += 1;
      body += `\n${lines[last]}`;
      close = closing(body, quote);
    }
    // A quote that is never closed is taken as part of a value of one line, so it does not swallow the lines after it.
    if (close >= 0) index = last;
    const inside = close < 0 ? rest : body.slice(0, close);
    found.set(name, quote === '"' ? inside.replace(/\\(.)/g, (whole: string, letter: string) => ESCAPES[letter] ?? whole) : inside);
  }
  return { pairs: [...found].map(([name, value]) => ({ name, value })), skipped };
}

// Where the quote that ends a value is, or -1. In double quotes a backslash keeps the character after it from counting.
function closing(body: string, quote: string) {
  for (let index = 0; index < body.length; index += 1) {
    if (quote === '"' && body[index] === "\\") index += 1;
    else if (body[index] === quote) return index;
  }
  return -1;
}

// Whether pasted text is lines of names and values, and so belongs in rows of its own instead of in the box it was pasted into.
export const looksLikeEnv = (text: string) => ASSIGNMENT.test(text.split("\n").find((line) => line.trim() !== "" && !line.trim().startsWith("#")) ?? "");
