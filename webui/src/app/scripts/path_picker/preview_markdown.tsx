import "../../styles/stackops_guide.css";
import { useMemo } from "react";
import { DomNode } from "../../../scripts/DomNode";
import { renderMarkdown } from "../spaces/stackops/guide/markdown";
import { fileAddress } from "./api";
import { colourCode } from "./preview_code";

const PICTURES = /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i;
const NAMED = /^[a-z][a-z0-9+.-]*:|^\/\//i;

// A path as it is written on disk. One whose escapes do not make sense is left as it came.
function plain(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

// A Markdown file laid out for reading. A link to the web opens in a new tab, a link to another file opens that file in the explorer
// (`onOpen`, where there is one), and a picture is shown when it is a file on this machine. `folder` is the folder the file is in.
function layMarkdown(text: string, folder: string, onOpen: (path: string) => void) {
  const beside = (path: string) => (/^([\\/]|~)/.test(path) ? path : `${folder}/${path}`);
  let headings: { slug: string; element: HTMLElement }[] = [];
  const made = renderMarkdown(text, {
    link(address: string) {
      if (address.startsWith("#")) {
        const wanted = plain(address.slice(1)).toLowerCase().replace(/^-+/, "");
        return { jump: () => headings.find((heading) => heading.slug === wanted)?.element.scrollIntoView({ behavior: "smooth", block: "start" }) };
      }
      if (/^(https?:|mailto:)/i.test(address)) return { href: address };
      const path = plain(address.split("#")[0]);
      return NAMED.test(address) || path === "" ? null : { jump: () => onOpen(beside(path)) };
    },
    picture(source: string) {
      const path = plain(source.split(/[?#]/)[0]);
      return NAMED.test(source) || !PICTURES.test(path) ? null : fileAddress(beside(path));
    },
  });
  headings = made.headings;
  // The lines of code in it get their colours once the library is there. The renderer names each block's language over it.
  for (const block of made.element.querySelectorAll(".stackops-guide-md-code")) {
    const code = block.querySelector("code");
    const language = block.querySelector("header span");
    if (code && language) void colourCode(code, code.textContent ?? "", language.textContent?.toLowerCase() ?? "");
  }
  return made.element;
}

export default function Markdown({ text, folder, onOpen }: { text: string; folder: string; onOpen: (path: string) => void }) {
  const article = useMemo(() => layMarkdown(text, folder, onOpen), [text, folder, onOpen]);
  return <DomNode node={article} />;
}
