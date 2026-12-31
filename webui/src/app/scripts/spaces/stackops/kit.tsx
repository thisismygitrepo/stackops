import { Children, useMemo } from "react";
import type { Activity } from "../../activity";
import { agentButton } from "../../agent_ask";
import { orRestart } from "../../server_restart";
import { backLink } from "../../space_kit";
import { button, notice } from "../../widgets";
import { PAGE_ADDRESS, PAGE_TITLE, areaOf, type Area } from "./words";

// What "Ask an agent" is told on each view: what the view is made of, and what people most often ask there.
const ASK: Record<Area, { about: string; ideas: string[] }> = {
  commands: {
    about:
      "Every command of the StackOps command line as a tree that can be searched, each with its options, the line to type and where its code is. The tree can be saved as a Graphviz file or as a chart.",
    ideas: ["Which command does …?", "What does this option do?"],
  },
  "python-api": {
    about:
      "What StackOps offers to Python code: the modules, classes, functions and constants its docs name, each with its import line and signature, and the rules that decide what is listed.",
    ideas: ["How do I call … from Python?", "Why is this name not in the list?"],
  },
  guide: {
    about:
      "The StackOps readme laid out for reading, and the full documentation, which can be served from this machine when StackOps runs from its source folder.",
    ideas: ["Where do the docs explain …?", "Why can the docs not run here?"],
  },
  offline: {
    about:
      "Offline installers: packages that put StackOps on a machine without internet. One that is published can be downloaded, or one can be built from what is installed on this machine.",
    ideas: ["What goes into the installer?", "How do I use it on the other machine?"],
  },
  maintain: {
    about:
      "Where the StackOps source folder stands in git, the version it carries against the newest release on PyPI, and the maintainer's tools: the release, the files StackOps builds from its own code, and the Docker images. A release with its publish step commits and pushes, so never start one unasked.",
    ideas: ["What does a release change, step by step?", "Why does a generated file show as changed?"],
  },
  check: {
    about: "Runs devops self check-webui. It reads every script and stylesheet and opens each route in an isolated browser.",
    ideas: ["What does this problem mean, and which file is it in?", "Fix the problems the last check found."],
  },
};

// A view's own "Ask an agent", for its head.
export function useAsk(activity: Activity, id: Area) {
  return useMemo(() => {
    const area = areaOf(id);
    return agentButton(activity, { title: area.title, commands: area.commands, ...ASK[id] });
  }, [activity, id]);
}

// The head every view of the page starts with, the same as a view of any other page: the way back, the view's title and what it is for, and
// its buttons. The Toolbox leaves its own heading for the collection out while a view is on show (spaces/toolbox.tsx).
export function partHead({ title, lede, actions }: { title: string; lede: string; actions: React.ReactNode[] }) {
  return (
    <header className="view-head">
      <div className="view-title">
        {backLink(PAGE_ADDRESS, PAGE_TITLE)}
        <h1>{title}</h1>
        <p>{lede}</p>
      </div>
      <div className="view-actions">{Children.toArray(actions)}</div>
    </header>
  );
}

// What the server or a program said, word for word, for whoever wants it. It never stands in for the explanation.
export function Details({ text }: { text: string }) {
  return (
    <details className="stackops-details">
      <summary>Details</summary>
      <pre>{text}</pre>
    </details>
  );
}

// A reading that failed, in the place of what it would have shown: what did not work in plain words, a way to try again, and the raw answer
// behind Details.
export function readFailure({ title, body, raw, retry }: { title: string; body: string; raw: string; retry(): void }) {
  return notice({
    glyph: "alert",
    tone: "bad",
    title,
    body,
    action: (
      <>
        {orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: () => retry() }))}
        {raw && <Details text={raw} />}
      </>
    ),
  });
}
