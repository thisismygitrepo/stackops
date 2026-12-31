import { shellQuote, splitArguments } from "../../../../../scripts/dom";

export type Program = "croc" | "wormhole";
export type Transfer = {
  code: string;
  program: Program;
  relay: string;
  lock?:
    | { kind: "password"; password: string }
    | { kind: "private" }
    | { kind: "recipient"; fingerprint: string }
    | { kind: "public"; key: string };
};

const COMMAND_WORDS = new Set(
  "stackops devops d network nw n receive rx r croc export -- --yes uvx --from magic-wormhole wormhole w --backend -b --accept-file".split(" "),
);
const WORMHOLE_CODE = /^\d{1,3}-[a-z]+-[a-z]+$/i;
const SECRET = /^[a-zA-Z0-9]{32}$/;
const RELAY = /^(?:\w[\w.-]*|\[[a-fA-F0-9:]+\]):\d{1,5}$/;

function sendProposal(text: string): Transfer | undefined {
  const match = /^devops network send <path> --code ([a-zA-Z0-9]{32}) (.+)$/.exec(text);
  if (!match) return;
  const [, code, options] = match;
  const transfer = { code, program: "croc" as const, relay: "" };
  const password = /^--encryption symmetric --password ([a-zA-Z0-9]{32})$/.exec(options);
  if (password) return { ...transfer, lock: { kind: "password", password: password[1] } };
  const recipient = /^--encryption asymmetric --recipient ((?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})!)$/.exec(options);
  if (recipient) return { ...transfer, lock: { kind: "recipient", fingerprint: recipient[1] } };
  const key = /^--public-key ([A-Z2-7]+)$/.exec(options);
  if (key) return { ...transfer, lock: { kind: "public", key: key[1] } };
}

function receiveProposal(command: string): Transfer | undefined {
  const match = /^devops network receive --encryption (?:asymmetric|symmetric --password ([a-zA-Z0-9]{32})) (?:-- --relay (\S+) )?([a-zA-Z0-9]{32})$/.exec(command);
  if (!match) return;
  const [, password, relay = "", code] = match;
  if (relay && !RELAY.test(relay)) return;
  return { code, program: "croc", relay, lock: password ? { kind: "password", password } : { kind: "private" } };
}

export function readTransfer(text: string, direction: "send" | "receive", scanned: boolean): Transfer | undefined {
  const value = text.trim();
  if (direction === "send") return sendProposal(value);
  const lines = value.split(/\r?\n/);
  if (lines.length >= 5 && lines[0].startsWith("I'm sending you ")) return receiveProposal(lines[lines.length - 3]);
  if (value.includes("--encryption")) return receiveProposal(value);
  if (lines.length !== 1 || value.includes("devops network send ")) return;

  const words = splitArguments(value);
  let code = "";
  let relay = "";
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    if (word === "--relay") {
      relay = words[++index];
      if (!relay || (scanned && !RELAY.test(relay))) return;
    } else if (word.startsWith("CROC_SECRET=")) code = word.slice("CROC_SECRET=".length);
    else if (!COMMAND_WORDS.has(word)) {
      if (word.startsWith("-") || code) return;
      code = word;
    }
  }
  if (!code || code.startsWith("-")) return;
  if (scanned) {
    const bare = value === code && (SECRET.test(code) || /^\d+-[\w-]+$/.test(code));
    const command = /^(?:devops network receive |uvx --from magic-wormhole wormhole receive |CROC_SECRET=|croc )/.test(value);
    if ((!bare && !command) || shellQuote(code) !== code) return;
  }
  const wormhole = !relay && (words.includes("wormhole") || (words.length === 1 && WORMHOLE_CODE.test(code)));
  return { code, relay, program: wormhole ? "wormhole" : "croc" };
}
