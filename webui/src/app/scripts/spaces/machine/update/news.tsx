import { Children, Fragment } from "react";
import { type CurrentState, type Latest, shortId } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { button, notice, skeleton } from "../../../widgets";
import { plural, relativeTime } from "../../../words";

const outside = (href: string, ...children: React.ReactNode[]) => (
  <a className="link" href={href} target="_blank" rel="noopener noreferrer">
    {Children.toArray(children)}
  </a>
);
const stamp = (value: string) => (
  <span className="dim" title={new Date(value).toLocaleString()}>
    {relativeTime(value)}
  </span>
);

// What an update would bring: the commits the source folder does not have yet, or the releases newer than the installed one, newest first.
// Having nothing to list, and having no answer, are states of their own.
export function News({ state, latest, onRetry }: { state: CurrentState; latest: Latest | null; onRetry(): void }) {
  const retry = () => button({ label: "Check again", glyph: "refresh", small: true, onclick: onRetry });

  function commitRow(commit: Wire.CommitNote) {
    return (
      <li key={commit.sha}>
        <i className="machine-update-dot" />
        <div>
          {outside(commit.url, commit.title || "No message")}
          <p>
            {commit.author && <span>{commit.author}</span>}
            {stamp(commit.committed_at)}
            <code>{shortId(commit.sha)}</code>
          </p>
        </div>
      </li>
    );
  }

  function releaseRow(release: Wire.ReleaseNote, page: string) {
    return (
      <li key={release.version}>
        <i className="machine-update-dot" />
        <div>
          {outside(`${page}/${release.version}/`, release.version)}
          <p>
            {"Came out "}
            {stamp(release.released_at)}
          </p>
        </div>
      </li>
    );
  }

  // Drawn again only when what it lists changed: the list rises into place, and doing that on every visit made it jump.
  function panel(body: React.ReactNode, count: string) {
    return (
      <section className="machine-update-card machine-update-news">
        <header className="machine-update-card-head">
          <h2>What is new</h2>
          <span className="count">{count}</span>
        </header>
        <div className="machine-update-news-body">{body}</div>
      </section>
    );
  }
  if (state.route === "checkout" && state.checkout.problem !== "") {
    return panel(
      notice({
        glyph: "folder",
        title: "Nothing to compare",
        body: "The source folder has to be readable before the page can say what is new for it.",
      }),
      "",
    );
  }
  if (latest === null) {
    return panel(skeleton(3, "row"), "");
  }
  if (latest.trouble || latest.source === "none") {
    const site = latest.source === "index" ? "PyPI" : "GitHub";
    const body =
      latest.source === "none"
        ? "This branch does not follow one on GitHub, so there is no public list of its commits to read. The update itself still pulls from wherever the branch points."
        : latest.trouble === "server"
          ? `The StackOps server could not ask ${site}. It said: ${latest.problem}`
          : `${site} did not say what is new. That does not stop the update, which asks again by itself.`;
    return panel(
      notice({
        glyph: "globe",
        title: latest.source === "none" ? "Nothing online to compare with" : `No answer from ${site}`,
        body,
        action: latest.source === "none" ? undefined : retry(),
      }),
      "",
    );
  }
  const items = latest.source === "index" ? latest.releases : latest.commits;
  if (items.length === 0) {
    const head = state.checkout?.head;
    const body =
      latest.source === "index"
        ? `${latest.version} is the newest release and you have it.`
        : head
          ? `You are on the newest commit GitHub has, or past it. Yours is "${head.title}".`
          : "You have every commit GitHub has.";
    return panel(
      notice({
        glyph: "check",
        tone: "good",
        title: "Nothing new",
        body,
        action: outside(latest.page, icon("external", 13), <span>{latest.source === "index" ? "See it on PyPI" : "See the history on GitHub"}</span>),
      }),
      "",
    );
  }
  const count = `${plural(items.length, latest.source === "index" ? "release" : "commit")}${latest.more ? " or more" : ""}`;
  const page = latest.page.replace(/\/[^/]+\/$/, "");
  const rows = latest.source === "index" ? latest.releases.map(release => releaseRow(release, page)) : latest.commits.map(commitRow);
  return panel(
    <Fragment>
      <ol className="machine-update-timeline">{rows}</ol>
      <p className="machine-update-more">
        {latest.more && (
          <span>{latest.source === "index" ? "Older releases are left out. " : "GitHub lists the newest ones only, so there may be more. "}</span>
        )}
        {outside(
          latest.page,
          icon("external", 13),
          <span>{latest.source === "index" ? "The newest release on PyPI" : "The full history on GitHub"}</span>,
        )}
      </p>
    </Fragment>,
    count,
  );
}
