import { icon } from "../../../../scripts/dom";
import { Segments } from "../../controls";
import { WAYS, drawn, exactLabel, meaningOf } from "./sync_words";
import type { SyncModel } from "./sync_api";

const FLOW_GLYPHS = { up: () => icon("arrow", 20), down: () => icon("back", 20), both: () => drawn("both", 20) };

export function Flow({ way }: Pick<SyncModel, "way">) {
  return (
    <div className="cloud-sync-flow" data-way={way} aria-hidden="true">
      <i />
      <span>{FLOW_GLYPHS[way]()}</span>
      <i />
    </div>
  );
}

export function Way({ model, onWay, onExact }: { model: SyncModel; onWay: (way: SyncModel["way"]) => void; onExact: (value: boolean) => void }) {
  const meaning = meaningOf(model);
  return (
    <section className="cloud-sync-way" aria-label="Which way the files go">
      <div className="cloud-sync-way-bar">
        <Segments options={WAYS} chosen={model.way} onPick={onWay} />
        {model.way !== "both" && (
          <button className="cloud-sync-exact" type="button" role="switch" aria-checked={model.exact} onClick={() => onExact(!model.exact)}>
            <i className="switch" />
            <span>{exactLabel(model)}</span>
          </button>
        )}
      </div>
      <p className={`cloud-sync-meaning ${meaning.tone}`}>
        {icon(meaning.tone === "bad" ? "alert" : "info", 16)}
        <span>
          {meaning.text}
          {meaning.strong && (
            <>
              {" "}
              <strong>{meaning.strong}</strong>
            </>
          )}
        </span>
      </p>
    </section>
  );
}
