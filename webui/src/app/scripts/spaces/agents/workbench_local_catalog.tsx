import { useState } from "react";
import type * as Wire from "../../../../api/contracts";
import type { AppContext } from "../../context";
import { icon } from "../../../../scripts/dom";
import { useLivePanel } from "../../live_panel";
import { avatar, button, notice, pill } from "../../widgets";
import { humanize, plural, relativeTime } from "../../words";
import { cardHead } from "./workbench_kit";

// Twelve fill whole rows whether the grid is two, three or four cards wide.
const FIRST_MODELS = 12;
const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

const outside = (href: string, label: string) => (
  <a className="link wb-outside" href={href} target="_blank" rel="noopener noreferrer">
    <span>{label}</span>
    {icon("external", 12)}
  </a>
);
const gigabytes = (size: Wire.DownloadSize | undefined) =>
  size ? (size.minimum_gb === size.maximum_gb ? `${size.minimum_gb} GB` : `${size.minimum_gb}–${size.maximum_gb} GB`) : "";

// The catalog answers with Ollama model families, or with single Hugging Face models when the vLLM catalog is chosen under Options.
function ollamaCard(model: Wire.CatalogModel, tools: AppContext["tools"]) {
  const pull = (tag: string) => tools.open("agents local pull", { preset: { model: tag } });
  return (
    <article className="wb-card lit">
      {cardHead(avatar(model.name, 40), model.name, `${model.pulls} downloads · updated ${model.updated}`)}
      <p className="wb-clamp" title={model.description}>
        {model.description}
      </p>
      {model.sizes.length > 0 && (
        <div className="wb-sizes">
          {model.sizes.map(size => {
            const tag = `${model.name}:${size}`;
            const detail = [size.toUpperCase(), gigabytes(model.download_sizes_gb?.[size])].filter(Boolean).join(" · ");
            return (
              <button className="wb-size-pull" type="button" title={`Download ${tag} with Ollama`} onClick={() => pull(tag)}>
                {icon("download", 12)}
                <span>{detail}</span>
              </button>
            );
          })}
        </div>
      )}
      <footer>
        <div className="chip-row">{model.capabilities.map(capability => pill(humanize(capability)))}</div>
        <div className="wb-line-actions">
          {outside(`https://ollama.com/library/${encodeURIComponent(model.name)}`, "ollama.com")}
          {model.sizes.length === 0 &&
            button({ label: "Pull", glyph: "download", small: true, title: `Download ${model.name} with Ollama`, onclick: () => pull(model.name) })}
        </div>
      </footer>
    </article>
  );
}

function huggingFaceCard(model: Wire.VllmCatalogModel, tools: AppContext["tools"]) {
  const [owner, name] = model.name.includes("/") ? model.name.split("/") : ["", model.name];
  return (
    <article className="wb-card lit">
      {cardHead(avatar(owner || name, 40), name, owner)}
      <div className="chip-row">
        {pill(`${(model.parameters / 1e9).toFixed(1)} billion parameters`)}
        {model.task && pill(humanize(model.task))}
      </div>
      <span className="dim">{`${compact.format(model.downloads)} downloads · updated ${relativeTime(model.updated)}`}</span>
      <footer>
        {outside(`https://huggingface.co/${model.name}`, "huggingface.co")}
        {button({
          label: "Serve it",
          glyph: "play",
          small: true,
          onclick: () => tools.open("agents local serve", { preset: { model: model.name } }),
        })}
      </footer>
    </article>
  );
}

export function useCatalogPanel({ tools }: { tools: AppContext["tools"] }) {
  const [all, showAll] = useState(false);
  // The catalog is read from the internet and takes seconds, and nothing done on this machine changes it. So it is `lasting`: it is fetched on
  // arrival, by its refresh button and when its search or Options change, and not again each time a task finishes somewhere in the app.
  return useLivePanel<(Wire.CatalogModel | Wire.VllmCatalogModel)[]>({
    title: "Models you can download",
    path: "agents local discover",
    extra: ["--json"],
    locked: ["timeout"],
    surface: { query: "Find a model" },
    skeletonShape: "card",
    lasting: true,
    render: (data, { setCount }) => {
      setCount(Array.isArray(data) && data.length ? plural(data.length, "model") : "");
      return null;
    },
    // Drawn on every repaint, so "Show more" takes effect without the list being fetched again.
    children: data => {
      const models = Array.isArray(data) ? data : [];
      if (models.length === 0)
        return notice({ glyph: "search", title: "Nothing matches", body: "Try another word, or a wider size range under Options." });
      const shown = all ? models : models.slice(0, FIRST_MODELS);
      return (
        <div className="stack">
          <div className="card-grid">{shown.map(model => ("parameters" in model ? huggingFaceCard(model, tools) : ollamaCard(model, tools)))}</div>
          {models.length > shown.length &&
            button({ label: `Show ${models.length - shown.length} more`, small: true, tone: "ghost", className: "wb-more-models", onclick: () => showAll(true) })}
        </div>
      );
    },
  });
}
