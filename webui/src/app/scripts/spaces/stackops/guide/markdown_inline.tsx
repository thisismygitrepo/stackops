import { useState, isValidElement, Children } from "react";

type InlineNode = string | React.ReactElement;
export type GuideLink = { label: string; href: string };
export interface MarkdownContext {
  link(address: string): { href: string; jump?: never } | { href?: never; jump: () => void } | null;
  picture(source: string): string | null;
  headings: { level: number; text: string; slug: string; ref: React.RefObject<HTMLHeadingElement | null> }[];
  links: GuideLink[];
  slugs: Set<string>;
  system?: RegExp;
  highlight?: boolean;
}

// The part of Markdown that lies inside a line: code, links, pictures, emphasis and the few HTML tags a readme uses for the same things.
// Every piece becomes an element made by name from the short lists below. Text is only ever set as text, and a tag that is not on a list
// is shown the way it was typed, so nothing a readme says can run in the page.
const ENTITIES: Record<string, number> = {
  amp: 38,
  lt: 60,
  gt: 62,
  quot: 34,
  apos: 39,
  nbsp: 160,
  copy: 169,
  reg: 174,
  trade: 8482,
  hellip: 8230,
  mdash: 8212,
  ndash: 8211,
  rarr: 8594,
  larr: 8592,
  middot: 183,
};
const PAIRED: Record<string, "strong" | "em" | "code" | "kbd" | "sub" | "sup" | "del" | "u" | "small" | "span" | "a"> = {
  strong: "strong",
  b: "strong",
  em: "em",
  i: "em",
  code: "code",
  kbd: "kbd",
  sub: "sub",
  sup: "sup",
  del: "del",
  s: "del",
  u: "u",
  small: "small",
  span: "span",
  a: "a",
};
const CODE = /^(`+)(?!`)([\s\S]*?[^`])\1(?!`)/;
const PICTURE = /^!\[([^\]]*)\]\(\s*<?([^\s<>)]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/;
const LINK = /^\[((?:[^[\]\\]|\\.|\[[^[\]]*\])*)\]\(\s*<?([^\s<>)]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/;
const AUTOLINK = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/;
const BARE = /^https?:\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]]/;
// What a bare address is shown as: itself without its scheme. One of GitHub's attachments is a string of letters nobody reads, and on
// GitHub it plays as a video where it stands, so here it says where it leads.
const ATTACHMENT = /^https:\/\/github\.com\/user-attachments\/assets\//;
const bareLabel = (address: string) => (ATTACHMENT.test(address) ? "Watch the recording on GitHub" : address.replace(/^https?:\/\//, ""));
const ENTITY = /^&(?:#x[0-9a-f]+|#\d+|[a-z]+);/i;
const TAG = /^<([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z][\w-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>/;
const MARKS = {
  "*": [/^\*\*(?=\S)([\s\S]*?\S)\*\*/, /^\*(?=[^\s*])([\s\S]*?[^\s*])\*(?!\*)/],
  _: [/^__(?=\S)([\s\S]*?\S)__(?!\w)/, /^_(?=[^\s_])([\s\S]*?[^\s_])_(?!\w)/],
};

export function decodeEntities(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    const point =
      name[0] !== "#" ? ENTITIES[name.toLowerCase()] : Number.parseInt(name.slice(/^#x/i.test(name) ? 2 : 1), /^#x/i.test(name) ? 16 : 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });
}

export function attributesOf(text: string = "") {
  const found: Record<string, string> = {};
  for (const [, name, double, single, bare] of text.matchAll(/([a-zA-Z][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g))
    found[name.toLowerCase()] = decodeEntities(double ?? single ?? bare ?? "");
  return found;
}

export function textOf(nodes: React.ReactNode): string {
  return Children.toArray(nodes)
    .map(node => (isValidElement<{ children?: React.ReactNode }>(node) ? textOf(node.props.children) : typeof node === "string" ? node : ""))
    .join("")
    .trim();
}

// `context.link(address)` says where a link may lead: `{ href }` for an address on the web, `{ jump }` for a place in the same text, or
// nothing for an address that is not followed, whose words are then shown without a link.
function linkOf(address: string, children: InlineNode[], context: MarkdownContext) {
  const target = context.link(address);
  if (!target) return <span>{children}</span>;
  context.links.push({ label: textOf(children), href: target.href ?? "" });
  if (target.jump)
    return (
      <button className="stackops-guide-md-link" type="button" onClick={target.jump}>
        {children}
      </button>
    );
  return (
    <a className="stackops-guide-md-link" href={target.href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

// `context.picture(source)` gives the address a picture is served from on this machine, or nothing. A picture that lives on the web is
// not fetched: its caption stands in for it, so reading the readme asks no other site for anything.
function pictureOf(source: string, caption: string, context: MarkdownContext) {
  const address = context.picture(source);
  // The caption in place of the picture: a plain mark for one that lives on the web, a fainter one for one that is not on this machine.
  const stand = (missing: boolean) => <span className={`stackops-guide-md-badge${missing ? " missing" : ""}`}>{caption || "Picture"}</span>;
  if (address === null) return stand(!/^(https?:)?\/\//i.test(source));
  return <Picture address={address} caption={caption} />;
}

function Picture({ address, caption }: { address: string; caption: string }) {
  const [missing, setMissing] = useState(false);
  const picture = missing ? (
    <span className="stackops-guide-md-badge missing">{caption || "Picture"}</span>
  ) : (
    <img className="stackops-guide-md-picture" src={address} alt={caption} loading="lazy" onError={() => setMissing(true)} />
  );
  return picture;
}

function tagAt(rest: string, context: MarkdownContext) {
  const remark = /^<!--[\s\S]*?-->/.exec(rest);
  if (remark) return { length: remark[0].length, text: "" };
  const open = TAG.exec(rest);
  if (!open) {
    // A closing tag with nothing open before it is dropped when it is one of those read here.
    const close = /^<\/([a-zA-Z][a-zA-Z0-9]*)\s*>/.exec(rest);
    return close && Object.hasOwn(PAIRED, close[1].toLowerCase()) ? { length: close[0].length, text: "" } : null;
  }
  const name = open[1].toLowerCase();
  const attributes = attributesOf(open[2]);
  if (name === "br") return { length: open[0].length, node: <br /> };
  if (name === "img") return { length: open[0].length, node: pictureOf(attributes.src ?? "", attributes.alt ?? "", context) };
  if (!Object.hasOwn(PAIRED, name)) return null;
  const close = new RegExp(`</${name}\\s*>`, "i").exec(rest.slice(open[0].length));
  if (!close) return null;
  const children = inline(rest.slice(open[0].length, open[0].length + close.index), context);
  const Tag = PAIRED[name];
  return {
    length: open[0].length + close.index + close[0].length,
    node: name === "a" ? linkOf(attributes.href ?? "", children, context) : <Tag>{children}</Tag>,
  };
}

// The piece that starts at the front of `rest`, or nothing when its first character is plain text. `before` is the character ahead of it.
function pieceAt(rest: string, before: string, context: MarkdownContext) {
  const first = rest[0];
  let found;
  if (first === "\\") {
    if (rest[1] === "\n") return { length: 2, node: <br /> };
    return /[!-/:-@[-`{-~]/.test(rest[1] ?? "") ? { length: 2, text: rest[1] } : null;
  }
  if (first === "`")
    return (found = CODE.exec(rest))
      ? { length: found[0].length, node: <code>{found[2].replace(/\n/g, " ").replace(/^ (.*\S.*) $/, "$1")}</code> }
      : null;
  if (first === "!") return (found = PICTURE.exec(rest)) ? { length: found[0].length, node: pictureOf(found[2], found[1], context) } : null;
  if (first === "[")
    return (found = LINK.exec(rest)) ? { length: found[0].length, node: linkOf(found[2], inline(found[1], context), context) } : null;
  if (first === "<")
    return (found = AUTOLINK.exec(rest))
      ? { length: found[0].length, node: linkOf(found[1], [found[1].replace(/^mailto:/, "")], context) }
      : tagAt(rest, context);
  if (first === "h")
    return /[\s(>]/.test(before) && (found = BARE.exec(rest))
      ? { length: found[0].length, node: linkOf(found[0], [bareLabel(found[0])], context) }
      : null;
  if (first === "&") return (found = ENTITY.exec(rest)) ? { length: found[0].length, text: decodeEntities(found[0]) } : null;
  if (first === "*" || first === "_") {
    // An underscore inside a word is part of a name, not emphasis.
    if (first === "_" && /\w/.test(before)) return null;
    if ((found = MARKS[first][0].exec(rest))) return { length: found[0].length, node: <strong>{inline(found[1], context)}</strong> };
    return (found = MARKS[first][1].exec(rest)) ? { length: found[0].length, node: <em>{inline(found[1], context)}</em> } : null;
  }
  if (first === "~")
    return (found = /^~~(?=\S)([\s\S]*?\S)~~/.exec(rest)) ? { length: found[0].length, node: <del>{inline(found[1], context)}</del> } : null;
  if (first === " ") return (found = /^ {2,}\n/.exec(rest)) ? { length: found[0].length, node: <br /> } : null;
  return null;
}

// One run of text as a list of elements and strings, ready to be put inside a paragraph, a heading or a table cell.
export function inline(text: string, context: MarkdownContext): InlineNode[] {
  const nodes: InlineNode[] = [];
  let plain = "";
  let at = 0;
  while (at < text.length) {
    const piece = pieceAt(text.slice(at), at > 0 ? text[at - 1] : " ", context);
    if (piece?.node) {
      if (plain) nodes.push(plain);
      plain = "";
      nodes.push(piece.node);
    } else plain += piece ? piece.text : text[at] === "\n" ? " " : text[at];
    at += piece ? piece.length : 1;
  }
  if (plain) nodes.push(plain);
  return nodes;
}
