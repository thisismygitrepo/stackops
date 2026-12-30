import { useEffect, useState } from "react";

// What a file's name says about its language, where highlight.js does not know the ending by itself. The values are its names.
const BY_ENDING: Record<string, string> = {
  ini: "ini",
  cfg: "ini",
  conf: "ini",
  env: "ini",
  properties: "ini",
  lock: "ini",
  ipynb: "json",
  geojson: "json",
  webmanifest: "json",
  mjs: "javascript",
  cjs: "javascript",
  pyi: "python",
  htm: "xml",
  xhtml: "xml",
};
const BY_NAME: Record<string, string> = {
  makefile: "makefile",
  ".env": "ini",
  ".gitconfig": "ini",
  ".editorconfig": "ini",
  ".zshrc": "bash",
  ".zprofile": "bash",
  ".zshenv": "bash",
  ".bashrc": "bash",
  ".bash_profile": "bash",
  ".profile": "bash",
};
let library: Promise<typeof import("highlight.js").default | null> | null = null;

// highlight.js, which the server keeps a pinned copy of (`vendor_assets.py`), fetched with the first text that is coloured. A fetch that
// fails (a server started before the library was added, or a machine that is offline and has no copy yet) leaves the text plain, and is
// tried again with the next text.
function load() {
  library ??= import("/vendor/highlight.mjs").then(
    module => module.default,
    () => (library = null),
  );
  return library;
}

// The library hands its colours back as markup. Only its own spans are made again from that, by name, and everything else stays text, so
// nothing a file holds can become an element of the page.
function rebuild(from: ParentNode): React.ReactNode {
  return Array.from(from.childNodes, (node, index) =>
    node instanceof Element && node.localName === "span" ? (
      <span key={index} className={[...node.classList].filter(name => name.startsWith("hljs-")).join(" ")}>
        {rebuild(node)}
      </span>
    ) : (
      node.textContent
    ),
  );
}

// The language of a file, by the word its name gives for it: the ending, or the whole name of a file known by its name.
export function languageOf(name: string) {
  const lower = name.toLowerCase();
  const ending = lower.slice(lower.lastIndexOf(".") + 1);
  return BY_NAME[lower] ?? BY_ENDING[ending] ?? ending;
}

export function Highlighted({ text, language }: { text: string; language: string }) {
  const [result, setResult] = useState<{ text: string; language: string; content: React.ReactNode }>();
  useEffect(() => {
    let live = true;
    void load().then(highlighter => {
      if (!live || !highlighter?.getLanguage(language)) return;
      const markup = highlighter.highlight(text, { language, ignoreIllegals: true }).value;
      const parsed = new DOMParser().parseFromString(markup, "text/html");
      setResult({ text, language, content: rebuild(parsed.body) });
    });
    return () => {
      live = false;
    };
  }, [text, language]);
  return result?.text === text && result.language === language ? result.content : text;
}
