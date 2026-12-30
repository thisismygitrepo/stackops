import { createRef, isValidElement, useState, useEffect } from "react";
import { Highlighted } from "../../../path_picker/preview_code";
import { icon } from "../../../../../scripts/dom";
import { copyText, pill } from "../../../widgets";
import { attributesOf, inline, textOf, type MarkdownContext } from "./markdown_inline";

// Markdown laid out as page elements, for the readme. It covers what a readme is written with: headings, paragraphs, lists, tables, code,
// quotes, rules, and the HTML blocks used to centre a title or fold a section away. The app has no Markdown library, and one made for the
// web would hand the page HTML to trust; this builds each element itself (markdown_inline.ts says how the text inside a line is read).
const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const DIVIDER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const QUOTE = /^ {0,3}>\s?/;
const HOLDERS: Record<string, "div" | "details" | "blockquote"> = {
  div: "div",
  section: "div",
  center: "div",
  p: "div",
  details: "details",
  blockquote: "blockquote",
};
const OPENER = /^\s*<(div|section|center|p|details|blockquote)(\s[^>]*)?>\s*$/i;
const CLOSER = /^\s*<\/(div|section|center|p|details|blockquote)\s*>\s*$/i;
const ONE_LINE = /^\s*<(h[1-6]|summary|p|div)(\s[^>]*)?>(.*)<\/\1\s*>\s*$/i;
const insetOf = (line: string) => /^\s*/.exec(line)![0].length;

function Code({ code, language, highlight }: { code: string; language: string; highlight?: boolean }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1200);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="stackops-guide-md-code">
      <header>
        <span>{language || "text"}</span>
        <button
          className="stackops-guide-md-copy"
          type="button"
          title="Copy these lines"
          aria-label="Copy these lines"
          onClick={async () => setCopied(await copyText(code, "Select the lines and copy them by hand."))}
        >
          {icon(copied ? "check" : "copy", 14)}
        </button>
      </header>
      <pre>
        <code className={highlight ? "pick-code" : undefined}>
          {highlight ? <Highlighted text={code} language={language.toLowerCase()} /> : code}
        </code>
      </pre>
    </div>
  );
}

function headingOf(level: number, content: ReturnType<typeof inline>, context: MarkdownContext) {
  const words = textOf(content);
  const base =
    words
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "") || "part";
  let slug = base;
  for (let copy = 1; context.slugs.has(slug); copy += 1) slug = `${base}-${copy}`;
  context.slugs.add(slug);
  const Heading = (["h3", "h4", "h5", "h6"] as const)[Math.min(level - 1, 3)];
  const ref = createRef<HTMLHeadingElement>();
  context.headings.push({ level, text: words, slug, ref });
  return (
    <Heading key={slug} ref={ref} className={"stackops-guide-md-h" + level} data-slug={slug}>
      {content}
    </Heading>
  );
}

function closerOf(lines: string[], start: number, name: string) {
  let depth = 0;
  let fence = null;
  for (let index = start; index < lines.length; index += 1) {
    const mark = FENCE.exec(lines[index]);
    if (fence) {
      if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2]) fence = null;
    } else if (mark) fence = mark[1];
    else if (OPENER.exec(lines[index])?.[1].toLowerCase() === name) depth += 1;
    else if (CLOSER.exec(lines[index])?.[1].toLowerCase() === name && (depth -= 1) === 0) return index;
  }
  return lines.length;
}

function tableAt(lines: string[], start: number, context: MarkdownContext) {
  const split = (row: string) =>
    row
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split(/(?<!\\)\|/)
      .map(cell => cell.trim().replaceAll("\\|", "|"));
  const sides = split(lines[start + 1]).map(cell => (cell.startsWith(":") && cell.endsWith(":") ? "centre" : cell.endsWith(":") ? "right" : null));
  let end = start + 2;
  while (end < lines.length && lines[end].trim() !== "" && lines[end].includes("|")) end += 1;
  const row = (Cell: "td" | "th", text: string) => (
    <tr>
      {split(text).map((cell, column) => (
        <Cell key={column} className={sides[column] ?? undefined}>
          {inline(cell, context)}
        </Cell>
      ))}
    </tr>
  );
  return {
    end,
    element: (
      <div className="stackops-guide-md-table">
        <table>
          <thead>{row("th", lines[start])}</thead>
          <tbody>{lines.slice(start + 2, end).map((text: string) => row("td", text))}</tbody>
        </table>
      </div>
    ),
  };
}

function listAt(lines: string[], start: number, context: MarkdownContext) {
  const first = ITEM.exec(lines[start])!;
  const inset = first[1].length;
  const numbered = /\d/.test(first[2]);
  const sibling = (line: string) => {
    const item = ITEM.exec(line);
    return item && item[1].length >= inset && item[1].length < inset + 2 && /\d/.test(item[2]) === numbered ? item : null;
  };
  const items = [];
  let index = start;
  for (; index < lines.length; index += 1) {
    const line = lines[index];
    const item = sibling(line);
    if (item) items.push({ inset: item[1].length + item[2].length + 1, lines: [item[3]], loose: false });
    else if (line.trim() === "") {
      // A blank line stays in the list only when what follows it still belongs there.
      const next = lines.slice(index + 1).find((candidate: string) => candidate.trim() !== "");
      if (next === undefined || !(insetOf(next) >= inset + 2 || sibling(next))) break;
      items.at(-1)!.lines.push("");
      items.at(-1)!.loose = true;
    } else if (insetOf(line) >= inset + 2) items.at(-1)!.lines.push(line.slice(Math.min(insetOf(line), items.at(-1)!.inset)));
    else break;
  }
  const number = Number.parseInt(first[2], 10);
  const List = numbered ? "ol" : "ul";
  const element = (
    <List start={numbered && number !== 1 ? number : undefined}>
      {items.map(item => {
        const task = /^\[([ xX])\]\s+/.exec(item.lines[0]);
        const inside = blocksOf(task ? [item.lines[0].slice(task[0].length), ...item.lines.slice(1)] : item.lines, context);
        // An item of one paragraph is that paragraph's words, without the space a paragraph brings.
        const first = inside[0];
        const content =
          isValidElement<{ children: React.ReactNode }>(first) && first.type === "p" && !item.loose
            ? [first.props.children, ...inside.slice(1)]
            : inside;
        return (
          <li className={task ? "task" : undefined}>
            {task && <i className={`stackops-guide-md-box${task[1] === " " ? "" : " done"}`}>{task[1] !== " " && icon("check", 11)}</i>}
            {content}
          </li>
        );
      })}
    </List>
  );
  return { end: index, element };
}

function blocksOf(lines: string[], context: MarkdownContext): React.ReactNode[] {
  const out = [];
  let words: string[] = [];
  const flush = () => {
    if (words.length) out.push(<p>{inline(words.join("\n"), context)}</p>);
    words = [];
  };
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    let found;
    if ((found = FENCE.exec(line))) {
      flush();
      const fence = found[1];
      const closes = (candidate: string) => new RegExp(`^ {0,3}\\${fence[0]}{${fence.length},}\\s*$`).test(candidate);
      let end = index + 1;
      while (end < lines.length && !closes(lines[end])) end += 1;
      out.push(<Code code={lines.slice(index + 1, end).join("\n")} language={found[2]} highlight={context.highlight} />);
      index = end + 1;
    } else if (line.trim() === "") {
      flush();
      index += 1;
    } else if (/^\s*<!--/.test(line)) {
      // A remark for whoever edits the file, which a reader is not shown. It ends on the line that closes it.
      flush();
      let end = index;
      while (end < lines.length - 1 && !lines[end].includes("-->")) end += 1;
      words = [lines[end].slice(lines[end].indexOf("-->") + 3)].filter(rest => lines[end].includes("-->") && rest.trim() !== "");
      index = end + 1;
    } else if ((found = OPENER.exec(line))) {
      flush();
      const name = found[1].toLowerCase();
      const end = closerOf(lines, index, name);
      const centred = name === "center" || attributesOf(found[2]).align === "center";
      const Wrapper = HOLDERS[name];
      const inner = blocksOf(lines.slice(index + 1, end), context);
      const open = Wrapper === "details" && inner.some(item => isValidElement(item) && item.type === "summary" && context.system?.test(textOf(item)));
      out.push(
        <Wrapper className={centred ? "stackops-guide-md-centred" : undefined} open={open || undefined}>
          {inner}
        </Wrapper>,
      );
      index = end + 1;
    } else if ((found = ONE_LINE.exec(line))) {
      flush();
      const name = found[1].toLowerCase();
      const content = inline(found[3], context);
      out.push(
        name === "summary" ? (
          <summary>
            {content}
            {context.system?.test(textOf(content)) && pill("This machine", "accent")}
          </summary>
        ) : /^h\d$/.test(name) ? (
          headingOf(Number(name[1]), content, context)
        ) : (
          <p>{content}</p>
        ),
      );
      index += 1;
    } else if (CLOSER.test(line)) {
      flush();
      index += 1;
    } else if ((found = HEADING.exec(line))) {
      flush();
      out.push(headingOf(found[1].length, inline(found[2], context), context));
      index += 1;
    } else if (RULE.test(line)) {
      flush();
      out.push(<hr />);
      index += 1;
    } else if (line.includes("|") && index + 1 < lines.length && lines[index + 1].includes("|") && DIVIDER.test(lines[index + 1])) {
      flush();
      const table = tableAt(lines, index, context);
      out.push(table.element);
      index = table.end;
    } else if (QUOTE.test(line)) {
      flush();
      let end = index;
      while (end < lines.length && QUOTE.test(lines[end])) end += 1;
      out.push(
        <blockquote>
          {blocksOf(
            lines.slice(index, end).map(quoted => quoted.replace(QUOTE, "")),
            context,
          )}
        </blockquote>,
      );
      index = end;
    } else if (ITEM.test(line)) {
      flush();
      const list = listAt(lines, index, context);
      out.push(list.element);
      index = list.end;
    } else {
      words.push(line.replace(/^\s+/, ""));
      index += 1;
    }
  }
  flush();
  return out;
}

// `context` holds `link(address)` and `picture(source)`, which say what a link and a picture in the text may lead to (markdown_inline.ts).
// Comes back with the laid-out text, its headings in order and the links it holds.
export function renderMarkdown(text: string, context: Pick<MarkdownContext, "link" | "picture" | "system" | "highlight">) {
  const tracker: MarkdownContext = { ...context, links: [], headings: [], slugs: new Set() };
  const element = <article className="stackops-guide-md">{blocksOf(text.replace(/\r\n?/g, "\n").split("\n"), tracker)}</article>;
  return { element, headings: tracker.headings, links: tracker.links };
}
