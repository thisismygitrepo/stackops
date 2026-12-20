import { h, icon } from "/assets/scripts/dom.js";
import { createLivePanel } from "../../live_panel.js";
import { rise } from "../../motion.js";
import { avatar, button, notice, pill } from "../../widgets.js";
import { humanize, plural, relativeTime } from "../../words.js";
import { cardHead, compact } from "./workbench_kit.js";

const outside = (href, label) => h("a", { class: "link wb-outside", href, target: "_blank", rel: "noopener noreferrer" }, h("span", { text: label }), icon("external", 12));
const gigabytes = (size) => (size ? (size.minimum_gb === size.maximum_gb ? `${size.minimum_gb} GB` : `${size.minimum_gb}–${size.maximum_gb} GB`) : "");

// The catalog answers with Ollama model families, or with single Hugging Face models when the vLLM catalog is chosen under Options.
function ollamaCard(model, tools) {
  const pull = (tag) => tools.open("agents local pull", { preset: { model: tag } });
  return h(
    "article",
    { class: "wb-card lit" },
    cardHead(avatar(model.name, 40), model.name, `${model.pulls} downloads · updated ${model.updated}`),
    h("p", { class: "wb-clamp", title: model.description, text: model.description }),
    model.sizes.length > 0 && h(
      "div",
      { class: "wb-sizes", title: "Click a size to download it with Ollama" },
      model.sizes.map((size) => {
        const tag = `${model.name}:${size}`;
        const detail = [size.toUpperCase(), gigabytes(model.download_sizes_gb?.[size])].filter(Boolean).join(" · ");
        return h("button", { class: "wb-size-pull", type: "button", title: `Pull ${tag}`, onclick: () => pull(tag) }, icon("download", 12), h("span", { text: detail }));
      }),
    ),
    h(
      "footer",
      {},
      h("div", { class: "chip-row" }, model.capabilities.map((capability) => pill(humanize(capability)))),
      h(
        "div",
        { class: "wb-line-actions" },
        outside(`https://ollama.com/library/${encodeURIComponent(model.name)}`, "ollama.com"),
        button({ label: "Pull", glyph: "download", small: true, title: `Download ${model.name} with Ollama`, onclick: () => pull(model.name) }),
      ),
    ),
  );
}

function huggingFaceCard(model, tools) {
  const [owner, name] = model.name.includes("/") ? model.name.split("/") : ["", model.name];
  return h(
    "article",
    { class: "wb-card lit" },
    cardHead(avatar(owner || name, 40), name, owner),
    h("div", { class: "chip-row" }, pill(`${(model.parameters / 1e9).toFixed(1)} billion parameters`), model.task && pill(humanize(model.task))),
    h("span", { class: "dim", text: `${compact(model.downloads)} downloads · updated ${relativeTime(model.updated)}` }),
    h(
      "footer",
      {},
      outside(`https://huggingface.co/${model.name}`, "huggingface.co"),
      button({ label: "Serve it", glyph: "play", small: true, onclick: () => tools.open("agents local serve", { preset: { model: model.name } }) }),
    ),
  );
}

export function createCatalogPanel({ tools }) {
  // The catalog is read from the internet and takes seconds, and nothing done on this machine changes it. So it is `lasting`: it is fetched on
  // arrival, by its refresh button and when its Options change, and not again each time a task finishes somewhere in the app.
  return createLivePanel({
    title: "Models you can download",
    path: "agents local discover",
    extra: ["--json"],
    skeletonShape: "card",
    lasting: true,
    render: (data, { setCount }) => {
      const models = Array.isArray(data) ? data : [];
      setCount(models.length ? `${plural(models.length, "model")} · fetched live` : "");
      if (models.length === 0) return notice({ glyph: "search", title: "Nothing matches", body: "Try a wider size range or another search under Options." });
      return rise(h("div", { class: "card-grid" }, models.map((model) => ("parameters" in model ? huggingFaceCard(model, tools) : ollamaCard(model, tools)))));
    },
  });
}
