import { Children, Fragment, useEffect, useState, type CSSProperties, type ComponentProps, type MouseEventHandler, type ReactNode } from "react";
import { icon, tildify, toast } from "../../scripts/dom";
import { plainProblem } from "../../scripts/problems";
import { state } from "../../scripts/state";
import { hueOf, initialsOf } from "./words";

type Click = MouseEventHandler<HTMLButtonElement>;
type ButtonOptions = Omit<ComponentProps<"button">, "onClick"> & {
  "data-action"?: string;
  label?: string;
  glyph?: string;
  tone?: string;
  small?: boolean;
  onclick?: Click;
};

export function button({ key, label, glyph, tone = "plain", small, onclick, className, ...props }: ButtonOptions) {
  return (
    <button key={key} className={["btn", tone, small && "small", className].filter(Boolean).join(" ")} type="button" onClick={onclick} {...props}>
      {glyph && icon(glyph, small ? 14 : 16)}
      {label && <span>{label}</span>}
    </button>
  );
}

export const iconButton = (glyph: string, label: string, onclick: Click, props?: ComponentProps<"button">) => (
  <button className="icon-btn" type="button" title={label} aria-label={label} onClick={onclick} {...props}>
    {icon(glyph, 16)}
  </button>
);

export const pill = (text: string, tone = "") => <span className={"pill " + tone}>{text}</span>;
const tile = (hue: number, size: number) => ({ "--hue": hue, "--size": size + "px" }) as CSSProperties;
export const avatar = (name: string, size = 44) => (
  <span className="avatar" style={tile(hueOf(name), size)}>
    {initialsOf(name)}
  </span>
);
export const glyphTile = (glyph: string, hue: number, size = 44) => (
  <span className="tile" style={tile(hue, size)}>
    {icon(glyph, Math.round(size * 0.46))}
  </span>
);
export const emojiTile = (emoji: string, name: string, size = 44) => (
  <span className="tile emoji" style={tile(hueOf(name), size)}>
    {emoji}
  </span>
);
export const skeleton = (count: number, shape: string) =>
  Array.from({ length: count }, (_, index) => <div key={index} className={"skeleton " + shape} style={{ "--i": index } as CSSProperties} />);

// What stands in for a page, or one of its views, while its code is on the way: the shape of a page, so nothing jumps when it arrives.
export const pageLoading = (
  <div className="page-loading" role="status" aria-label="Loading">
    <div className="skeleton title" />
    <div className="skeleton lede" />
    <div className="card-grid">{skeleton(6, "card")}</div>
  </div>
);

type Notice = { glyph: string; title: string; body?: ReactNode; action?: ReactNode; tone?: string };
// What a failure said in its own words (an exception, a command line), folded away under what it means.
export const problemDetails = (detail: string) => (
  <details className="problem-details">
    <summary>Details</summary>
    <pre>{detail}</pre>
  </details>
);

// A notice that reports a failure (`tone: "bad"`) says it in plain words. The text it was given stays one click away.
export function notice({ glyph, title, body, action, tone = "" }: Notice) {
  const problem = tone === "bad" && typeof body === "string" ? plainProblem(body) : undefined;
  return (
    <div className={"notice " + tone} role={tone === "bad" ? "alert" : undefined}>
      <span className="notice-glyph">{icon(glyph, 22)}</span>
      <h3>{title}</h3>
      {body && <p>{problem ? problem.text : body}</p>}
      {action}
      {problem?.detail && problemDetails(problem.detail)}
    </div>
  );
}

// The same for a view that could not be read: what failed, a way to try again, and whatever else the view offers.
export function problemNotice({ title = "This didn't load", error, retry, action }: { title?: string; error: string | Error; retry?: () => void; action?: ReactNode }) {
  const again = retry && button({ label: "Try again", glyph: "refresh", small: true, onclick: retry });
  return notice({
    glyph: "alert",
    tone: "bad",
    title,
    body: typeof error === "string" ? error : error.message,
    action: again && action ? <div className="dialog-actions">{again}{action}</div> : (again ?? action),
  });
}

export function callout({
  tone,
  title,
  text,
  where,
  lead,
  href,
  extra,
}: {
  tone: string;
  title: string;
  text: string;
  where?: string;
  lead?: string;
  href?: string;
  extra?: ReactNode;
}) {
  const Wrapper = href ? "a" : "div";
  return (
    <Wrapper className={"health-callout " + tone} href={href}>
      <span className="callout-glyph">{icon(tone === "" ? "info" : "alert", 17)}</span>
      <div className="callout-text">
        <strong>
          {lead && <em>{lead} · </em>}
          {title}
        </strong>
        {text && <p>{text}</p>}
        {where && !href && pathChip(where)}
        {extra}
      </div>
      {href && icon("arrow", 15)}
    </Wrapper>
  );
}

export function sectionHead(title: string, ...tail: ReactNode[]) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {Children.toArray(tail)}
    </div>
  );
}

export function highlight(text: string, term: string) {
  const index = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  if (index < 0) return [text];
  return [text.slice(0, index), <mark key="match">{text.slice(index, index + term.length)}</mark>, text.slice(index + term.length)];
}

export const textBox = (value: string, properties?: ComponentProps<"input">) => (
  <input className="text-input" type="text" value={value} spellCheck={false} autoComplete="off" autoCapitalize="off" {...properties} />
);
export const field = (label: string, control: ReactNode, hint?: string) => (
  <label className="field">
    <span className="field-label">
      <span>{label}</span>
    </span>
    {control}
    {hint && <span className="field-hint">{hint}</span>}
  </label>
);

export function stat({
  glyph,
  hue,
  label,
  href,
  value,
  note,
}: {
  glyph: string;
  hue: number;
  label: string;
  href?: string;
  value?: number | string;
  note?: string;
}) {
  const Wrapper = href ? "a" : "div";
  return (
    <Wrapper key={label} className={"stat lit" + (value === undefined ? "" : " ready")} href={href}>
      {glyphTile(glyph, hue, 38)}
      <div className="stat-text">
        <span className="stat-label">{label}</span>
        <strong>{typeof value === "number" ? value.toLocaleString() : (value ?? "—")}</strong>
        <span className="stat-hint">{note}</span>
      </div>
    </Wrapper>
  );
}

export async function copyText(text: string, instead = "") {
  if (navigator.clipboard) await navigator.clipboard.writeText(text);
  else toast(("The browser only allows copying on localhost or HTTPS. " + instead).trimEnd());
  return Boolean(navigator.clipboard);
}

function Copy({ read, label }: { read: () => string; label?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1200);
    return () => clearTimeout(timer);
  }, [copied]);
  const chip = label !== undefined;
  return (
    <button
      type="button"
      className={chip ? "copy-chip" + (copied ? " copied" : "") : "icon-btn"}
      title={chip ? "Copy" : "Copy the output"}
      onClick={async event => {
        event.stopPropagation();
        if (await copyText(read(), chip ? "" : "Save the output instead.")) setCopied(true);
      }}
    >
      {chip && <span>{label}</span>}
      {icon(copied ? "check" : "copy", chip ? 13 : 16)}
    </button>
  );
}

export const copyChip = (text: string, label = text) => <Copy read={() => text} label={label} />;
export const pathChip = (path: string) => copyChip(path, tildify(path, state.boot.home));

export function outputActions(read: () => string, name: string) {
  const save = iconButton(
    "download",
    "Save the output as a file",
    () => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([read()], { type: "text/plain" }));
      link.download = name + ".txt";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    },
    { key: "save" },
  );
  return [<Copy key="copy" read={read} />, save] as const;
}

export function keyValue(pairs: ReadonlyArray<readonly [string, ReactNode]>) {
  return (
    <dl className="facts">
      {pairs.map(
        ([key, value], i) =>
          value != null &&
          value !== "" &&
          value !== false && (
            <Fragment key={i}>
              <dt>{key}</dt>
              <dd>{value}</dd>
            </Fragment>
          ),
      )}
    </dl>
  );
}
