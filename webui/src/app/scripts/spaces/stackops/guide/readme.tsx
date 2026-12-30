import { useMemo, useLayoutEffect, useRef } from "react";
import { useResource, useStale } from "../../../hooks";
import type * as W from "../../../../../api/contracts";
import type { Activity } from "../../../activity";
import { toast } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { button, copyText, notice, pathChip, sectionHead, skeleton } from "../../../widgets";
import { relativeTime } from "../../../words";
import { renderMarkdown } from "./markdown";
import { README_PATH, pictureAddress, readReadme } from "./words";
import type { GuideLink } from "./markdown_inline";

const NOWHERE = "https://readme.invalid/";
const SYSTEMS: Record<string, RegExp> = { macOS: /mac/i, Linux: /linux/i, Windows: /windows/i };

// Where a link or a picture of the readme points, read by the browser's own address reader so that an odd spelling cannot slip one past:
// an address on the web, or a path of its own, which lies in the source.
function placeOf(address: string) {
  try {
    const parsed = new URL(address, NOWHERE);
    return { parsed, inSource: parsed.href.startsWith(NOWHERE) };
  } catch {
    return null;
  }
}

// A path as it is written on disk. One whose escapes do not make sense is left as it came.
function plainPath(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

// The readme laid out for reading, on arrival: the file in the source folder, or the copy inside the installed package. `onLinks` hears
// the links it holds each time it is laid out.
export function Readme({ activity, onLinks, reveal }: { activity: Activity; onLinks: (links: GuideLink[]) => void; reveal: boolean }) {
  const { value: view, error, reload } = useResource(readReadme);
  const section = useRef<HTMLElement>(null);
  useStale(reload);
  const made = useMemo(() => (view && !view.problem ? lay(view) : undefined), [view?.text, view?.problem, view?.origin, view?.homepage]);
  const headings = made?.headings ?? [];
  const parts = headings.filter(heading => heading.level === 2);
  useLayoutEffect(() => {
    onLinks(made?.links ?? []);
  }, [made, onLinks]);
  useLayoutEffect(() => {
    if (reveal && view) section.current?.scrollIntoView({ block: "start" });
  }, [reveal, Boolean(view)]);
  const copy = button({
    disabled: !view?.text,
    label: "Copy the text",
    glyph: "copy",
    small: true,
    title: "Copies the readme the way it is written, as Markdown",
    onclick: async () => view?.text && (await copyText(view.text, "Select the text on the page instead.")) && toast("The readme is copied.", "info"),
  });
  const terminal = button({
    label: "Show in a terminal",
    glyph: "terminal",
    small: true,
    title: "Runs the command that prints the readme, in the Activity panel",
    onclick: () =>
      activity
        .start({ title: "Readme", emoji: "📚", arguments: README_PATH.split(" "), interactive: false, reveal: true })
        .catch((error: Error) => toast(error.message)),
  });
  function jumpTo(name: string) {
    const wanted = decodeURIComponent(name).toLowerCase().replace(/^-+/, "");
    headings.find(heading => heading.slug === wanted)?.ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function lay(fresh: W.ReadmeView) {
    const repository = /^https:\/\/github\.com\/[^/]+\/[^/]+\/?$/.test(fresh.homepage) ? fresh.homepage.replace(/\/$/, "") : "";
    const made = renderMarkdown(fresh.text, {
      system: SYSTEMS[state.boot.platform],
      link(address: string) {
        if (address.startsWith("#")) return { jump: () => jumpTo(address.slice(1)) };
        const place = placeOf(address);
        if (!place) return null;
        // A path of its own is followed to the project's page on the web, where the installed copy says which that is.
        if (place.inSource) return repository ? { href: `${repository}/blob/HEAD${place.parsed.pathname}${place.parsed.hash}` } : null;
        return ["http:", "https:", "mailto:"].includes(place.parsed.protocol) ? { href: place.parsed.href } : null;
      },
      // Only a picture kept in the source folder is shown, served by this machine. The installed package comes without them.
      picture(address: string) {
        const place = fresh.origin === "folder" ? placeOf(address) : null;
        return place?.inSource ? pictureAddress(plainPath(place.parsed.pathname.slice(1))) : null;
      },
    });
    return made;
  }
  const problem = error || view?.problem;
  return (
    <section className="stackops-guide-readme" ref={section}>
      {sectionHead("Readme", <span className="spacer" />, copy, terminal)}
      {view && (
        <p className="stackops-guide-source">
          {view.origin === "folder" ? (
            <>
              From the source folder: {pathChip(view.path)}
              {view.modified && " · changed " + relativeTime(view.modified)}
            </>
          ) : (
            <>
              The copy that came inside the installed package, version {view.version}. Pictures kept in the source folder are not part of it, so their
              captions stand in for them.
            </>
          )}
        </p>
      )}
      {parts.length > 1 && (
        <nav className="chip-row stackops-guide-contents" aria-label="Parts of the readme">
          {parts.map(heading => (
            <button key={heading.slug} className="chip-button" type="button" onClick={() => jumpTo(heading.slug)}>
              {heading.text}
            </button>
          ))}
        </nav>
      )}
      <div className="stackops-guide-readme-body">
        {problem
          ? notice({
              glyph: "alert",
              tone: "bad",
              title: "The readme could not be read",
              body: problem,
              action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => reload() }),
            })
          : (made?.element ?? skeleton(5, "row"))}
      </div>
    </section>
  );
}
