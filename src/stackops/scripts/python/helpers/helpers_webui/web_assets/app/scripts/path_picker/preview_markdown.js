import { h } from "/assets/scripts/dom.js";
import { renderMarkdown } from "../spaces/stackops/guide/markdown.js";
import { fileAddress } from "./api.js";
import { colourCode } from "./preview_code.js";

// The readme's renderer and its stylesheet, fetched with the first Markdown file that is previewed and not with the app's start.
const STYLES = "/assets/app/styles/stackops_guide.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

const PICTURES = /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i;
const NAMED = /^[a-z][a-z0-9+.-]*:|^\/\//i;

// A path as it is written on disk. One whose escapes do not make sense is left as it came.
function plain(path) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

// A Markdown file laid out for reading. A link to the web opens in a new tab, a link to another file opens that file in the explorer
// (`onOpen`, where there is one), and a picture is shown when it is a file on this machine. `folder` is the folder the file is in.
export function layMarkdown(text, folder, onOpen) {
  const beside = (path) => (/^([\\/]|~)/.test(path) ? path : `${folder}/${path}`);
  let headings = [];
  const made = renderMarkdown(text, {
    link(address) {
      if (address.startsWith("#")) {
        const wanted = plain(address.slice(1)).toLowerCase().replace(/^-+/, "");
        return { jump: () => headings.find((heading) => heading.slug === wanted)?.element.scrollIntoView({ behavior: "smooth", block: "start" }) };
      }
      if (/^(https?:|mailto:)/i.test(address)) return { href: address };
      const path = plain(address.split("#")[0]);
      return NAMED.test(address) || !onOpen || path === "" ? null : { jump: () => onOpen(beside(path)) };
    },
    picture(source) {
      const path = plain(source.split(/[?#]/)[0]);
      return NAMED.test(source) || !PICTURES.test(path) ? null : fileAddress(beside(path));
    },
  });
  headings = made.headings;
  // The lines of code in it get their colours once the library is there. The renderer names each block's language over it.
  for (const block of made.element.querySelectorAll(".stackops-guide-md-code")) {
    const code = block.querySelector("code");
    colourCode(code, code.textContent, block.querySelector("header span").textContent.toLowerCase());
  }
  return made.element;
}
