import { h } from "/assets/scripts/dom.js";
import { staleKeeper } from "../../../data.js";
import { skeleton } from "../../../widgets.js";
import { failNotice } from "../kit.js";
import { go } from "../words.js";
import { hashOf, readShares, shareHead } from "./kit.js";
import { createRunningList } from "./running.js";

const WATCH_MILLISECONDS = 5000;

// The frame every Share page stands in: its head, what the page itself builds once this machine has been read, and under it what is being
// shared right now. `build({ overview, context, reload, running })` returns `{ element, update(overview), adopt(preset) }`; it is called once,
// and `update` hears every later reading. Returns the `open` and `createPart` a feature exports (features.js).
export function sharePart({ share, lede, kinds, runningTitle, runningEmpty, build }) {
  let page = null;
  let arrival = {};

  function createPage(context) {
    let ticket = 0;
    let form = null;
    const failure = h("div");
    const holder = h("div", { class: "network-stack" }, skeleton(2, "card"));
    const running = kinds.length > 0 ? createRunningList({ title: runningTitle, kinds, empty: runningEmpty, onStopped: () => load() }) : null;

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
        running?.paint(overview.running);
      } catch (error) {
        if (mine !== ticket) return;
        keeper.spoil();
        if (form === null) holder.replaceChildren();
        failure.replaceChildren(failNotice(error, load));
      }
      if (mine === ticket) element.classList.remove("loading");
    }

    const element = h("div", { class: "network-part share-part", hidden: true }, shareHead({ share, lede, activity: context.activity, tools: context.tools, onRefresh: () => load() }), failure, h("div", { class: "network-stack" }, holder, running?.element));
    const keeper = staleKeeper(element, load);
    // A share can start or end outside this app at any moment, so the list is read again while the page is on screen.
    setInterval(() => element.isConnected && !element.closest("[hidden]") && !document.hidden && load(), WATCH_MILLISECONDS);
    return { element, show: () => keeper.load(), adopt: (given) => form?.adopt(given) };
  }

  return {
    open(_context, { preset }) {
      if (page) page.adopt(preset ?? {});
      else arrival = preset ?? {};
      go(hashOf(share));
    },
    createPart(context) {
      page ??= createPage(context);
      return page;
    },
  };
}
