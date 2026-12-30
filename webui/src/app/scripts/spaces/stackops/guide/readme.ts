import type * as W from "../../../../../api/contracts";
import type { Activity } from "../../../activity";
import { h, toast } from "../../../../../scripts/dom";
import { asError, state } from "../../../../../scripts/state";
import { button, copyText, notice, pathChip, pill, sectionHead, skeleton } from "../../../widgets";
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
export function createReadme({ activity, onLinks }: { activity: Activity; onLinks: (links: GuideLink[]) => void }) {
  let view: W.ReadmeView | null = null;
  let headings: ReturnType<typeof renderMarkdown>["headings"] = [];
  let ticket = 0;
  const source = h("p", { class: "stackops-guide-source" });
  const contents = h("nav", { class: "chip-row stackops-guide-contents", "aria-label": "Parts of the readme", hidden: true });
  const body = h("div", { class: "stackops-guide-readme-body" }, skeleton(5, "row"));
  const copy = button({
    label: "Copy the text", glyph: "copy", small: true, title: "Copies the readme the way it is written, as Markdown",
    onclick: async () => view?.text && (await copyText(view.text, "Select the text on the page instead.")) && toast("The readme is copied.", "info"),
  });
  const terminal = button({
    label: "Show in a terminal", glyph: "terminal", small: true, title: "Runs the command that prints the readme, in the Activity panel",
    onclick: () => activity.start({ title: "Readme", emoji: "📚", arguments: README_PATH.split(" "), interactive: false, reveal: true }).catch((error: Error) => toast(error.message)),
  });
  const element = h("section", { class: "stackops-guide-readme" }, sectionHead("Readme", h("span", { class: "spacer" }), copy, terminal), source, contents, body);

  function jumpTo(name: string) {
    const wanted = decodeURIComponent(name).toLowerCase().replace(/^-+/, "");
    headings.find((heading) => heading.slug === wanted)?.element.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function lay(fresh: W.ReadmeView) {
    const repository = /^https:\/\/github\.com\/[^/]+\/[^/]+\/?$/.test(fresh.homepage) ? fresh.homepage.replace(/\/$/, "") : "";
    const made = renderMarkdown(fresh.text, {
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
    headings = made.headings;
    // The folded section written for this machine's system is the one a reader here wants, so it arrives open and marked.
    for (const fold of made.element.querySelectorAll("details")) {
      const summary = fold.querySelector(":scope > summary");
      if (!summary || !SYSTEMS[state.boot.platform]?.test(summary.textContent ?? "")) continue;
      fold.open = true;
      summary.append(pill("This machine", "accent"));
    }
    const parts = headings.filter((heading) => heading.level === 2);
    contents.hidden = parts.length < 2;
    contents.replaceChildren(...parts.map((heading) => h("button", { class: "chip-button", type: "button", text: heading.text, onclick: () => jumpTo(heading.slug) })));
    body.replaceChildren(made.element);
    onLinks(made.links);
  }

  function paint(fresh: W.ReadmeView) {
    const changed = fresh.modified ? ` · changed ${relativeTime(fresh.modified)}` : "";
    source.replaceChildren(
      ...(fresh.origin === "folder"
        ? [h("span", { text: "From the source folder: " }), pathChip(fresh.path), h("span", { text: changed })]
        : [h("span", { text: `The copy that came inside the installed package, version ${fresh.version}. Pictures kept in the source folder are not part of it, so their captions stand in for them.` })]),
    );
    copy.disabled = !fresh.text;
    if (fresh.problem) {
      contents.hidden = true;
      body.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "The readme could not be read", body: fresh.problem, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: load }) }));
      onLinks([]);
    } else if (fresh.text !== view?.text || fresh.origin !== view?.origin) lay(fresh);
    view = fresh;
  }

  // The same text read again leaves the page as it is: how far it is scrolled and which sections are open stay.
  async function load() {
    const mine = (ticket += 1);
    try {
      const fresh = await readReadme();
      if (mine === ticket) paint(fresh);
    } catch (cause) {
      const error = asError(cause);
      if (mine !== ticket) return;
      view = null;
      body.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "The readme did not load", body: error.message, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: load }) }));
    }
  }

  return { element, load, reveal: () => element.scrollIntoView({ behavior: "smooth", block: "start" }) };
}
