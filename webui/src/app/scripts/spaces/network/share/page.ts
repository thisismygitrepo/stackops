import type { AppContext, Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { watchWhileVisible, staleKeeper } from "../../../data";
import { h } from "../../../../../scripts/dom";
import { skeleton } from "../../../widgets";
import { failNotice } from "../kit";
import { go } from "../words";
import { hashOf, readShares, shareHead, type Share } from "./kit";
import { createRunningList } from "./running";
export type ShareContext = {
  overview: Wire.ShareOverview;
  context: AppContext;
  reload: () => Promise<void>;
  running: ReturnType<typeof createRunningList>;
};
type ShareForm = { element: HTMLElement; update: (overview: Wire.ShareOverview) => void; adopt: (preset: Preset) => void };
type SharePage = {
  share: Share;
  lede: string;
  kinds: Wire.ShareKind[];
  runningTitle: string;
  runningEmpty: string;
  build: (options: ShareContext) => ShareForm;
};

const WATCH_MILLISECONDS = 5000;

// The frame every Share page stands in: its head, what the page itself builds once this machine has been read, and under it what is being
// shared right now. `build({ overview, context, reload, running })` returns `{ element, update(overview), adopt(preset) }`; it is called once,
// and `update` hears every later reading. Returns the `open` and `createPart` a feature exports (features.ts).
export function sharePart({ share, lede, kinds, runningTitle, runningEmpty, build }: SharePage) {
  let page: ReturnType<typeof createPage> | null = null;
  let arrival: Preset = {};

  function createPage(context: AppContext) {
    let ticket = 0;
    let form: ShareForm | null = null;
    const failure = h("div");
    const holder = h("div", { class: "network-stack" }, skeleton(2, "card"));
    const running = createRunningList({ title: runningTitle, kinds, empty: runningEmpty, onStopped: () => load() });

    async function load() {
      const mine = (ticket += 1);
      element.classList.add("loading");
      try {
        const overview = await readShares();
        if (mine !== ticket) return;
        failure.replaceChildren();
        if (form === null) {
          form = build({ overview, context, reload: load, running });
          holder.replaceChildren(form.element);
          form.adopt(arrival);
        } else form.update(overview);
        if (kinds.length) running.paint(overview.running);
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        if (mine !== ticket) return;
        keeper.spoil();
        if (form === null) holder.replaceChildren();
        failure.replaceChildren(failNotice(error, load));
      }
      if (mine === ticket) element.classList.remove("loading");
    }

    const element = h("div", { class: "network-part share-part", hidden: true }, shareHead({ share, lede, activity: context.activity, tools: context.tools, onRefresh: () => load() }), failure, h("div", { class: "network-stack" }, holder, kinds.length > 0 && running.element));
    const keeper = staleKeeper(element, load);
    // A share can start or end outside this app at any moment, so the list is read again while the page is on screen.
    if (kinds.length) watchWhileVisible(element, load, WATCH_MILLISECONDS);
    return { element, show: () => keeper.load(), adopt: (given: Preset) => form?.adopt(given) };
  }

  return {
    open(_context: AppContext, { preset }: { preset: Preset }) {
      if (page) page.adopt(preset ?? {});
      else arrival = preset ?? {};
      go(hashOf(share));
    },
    createPart(context: AppContext) {
      page ??= createPage(context);
      return page;
    },
  };
}
