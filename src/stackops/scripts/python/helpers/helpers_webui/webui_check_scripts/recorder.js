// The page's side of `devops self check-webui`. The check's own headless browser runs this before any script of the page, in every document
// (`agent-browser --init-script`), and then asks for one address at a time through `window.__stackopsCheck`. It only watches and reads: what
// the page logs, what it throws, which requests fail, what it tells the person went wrong, and whether the view on show was drawn.
(() => {
  if (window.__stackopsCheck) return;
  const now = () => performance.now();
  const check = { events: [], waiting: new Map(), last: now() };
  window.__stackopsCheck = check;
  const note = (kind, text) => {
    check.events.push({ kind, text: String(text).replace(/\s+/g, " ").trim().slice(0, 400) });
    check.last = now();
  };
  const said = (part) => (part instanceof Error ? part.message : typeof part === "string" ? part : JSON.stringify(part));
  const visible = (element) => !element.closest("[hidden]") && element.getClientRects().length > 0;

  // An element that did not load (a script, a stylesheet, a picture) says so on itself and nowhere else; anything else is an exception nobody caught.
  window.addEventListener(
    "error",
    (event) => {
      const target = event.target;
      if (target instanceof Element) note("request", `${target.src || target.href || target.tagName.toLowerCase()} did not load`);
      else note("exception", `${event.message}${event.filename ? ` (${new URL(event.filename, location.href).pathname}:${event.lineno})` : ""}`);
    },
    true,
  );
  window.addEventListener("unhandledrejection", (event) => note("exception", `A promise was rejected and nothing caught it: ${event.reason?.message ?? String(event.reason)}`));
  document.addEventListener("securitypolicyviolation", (event) => note("console", `The page's content policy blocked ${event.blockedURI || "an inline script or style"} (${event.violatedDirective})`));
  for (const level of ["error", "warn"]) {
    const original = console[level].bind(console);
    console[level] = (...parts) => {
      note("console", `${level === "warn" ? "Warning: " : ""}${parts.map(said).join(" ")}`);
      original(...parts);
    };
  }

  // A request that fails. An answer in the 400s that carries the app's own `error` is the server saying how things stand (signed out, no such
  // file), which the page shows in its own words; one without it, to an address the server does not have, is a route that is missing.
  const realFetch = window.fetch.bind(window);
  let serial = 0;
  window.fetch = async (input, options) => {
    const address = new URL(typeof input === "string" ? input : input.url, location.href);
    const call = `${options?.method ?? "GET"} ${address.pathname}`;
    const id = (serial += 1);
    check.waiting.set(id, call);
    check.last = now();
    try {
      const response = await realFetch(input, options);
      if (response.status >= 400) {
        const text = await response.clone().text().catch(() => "");
        let error;
        try {
          error = JSON.parse(text).error;
        } catch {
          error = undefined;
        }
        if (response.status >= 500) note("request", `${call} answered ${response.status}: ${error ?? text}`);
        else if (error === undefined && (response.status === 404 || response.status === 405)) note("request", `${call} answered ${response.status}: the server has no such route`);
      }
      return response;
    } catch (error) {
      if (!options?.signal?.aborted) note("request", `${call} got no answer: ${error.message}`);
      throw error;
    } finally {
      check.waiting.delete(id);
      check.last = now();
    }
  };

  // Anything that changes on the page, and any file that arrives, pushes back the moment the page counts as quiet.
  const stir = () => (check.last = now());
  new PerformanceObserver(stir).observe({ type: "resource", buffered: false });
  new MutationObserver((records) => {
    stir();
    for (const record of records) for (const node of record.addedNodes) if (node instanceof Element && node.classList.contains("toast") && node.classList.contains("error")) note("notice", node.textContent);
  }).observe(document, { childList: true, subtree: true, attributes: true, characterData: true });

  // What is on show: the view of the page that is open (the last of its parts when it has several), and any sheet or dialog over it.
  const shownNow = () => {
    const stage = document.querySelector("main.stage");
    const space = stage && [...stage.children].find((element) => !element.hidden);
    const parts = space ? [...space.querySelectorAll(".space-part, .toolbox-page > *")].filter(visible) : [];
    return [parts.at(-1) ?? space, ...document.querySelectorAll(".backdrop:not(.closing) > [role=dialog]")].filter(Boolean);
  };
  const placeholders = () => shownNow().flatMap((element) => [...element.querySelectorAll(".skeleton")].filter(visible)).length;

  // Resolves to whether the page went quiet: no request on its way and nothing changing for `quiet` milliseconds, within `limit`. A loading
  // placeholder on show means something is still on its way that leaves no trace here (a script the view adds, a timer), so the page is given
  // `patience` milliseconds of nothing happening before it counts as quiet with the placeholder still there.
  check.settle = async (quiet, patience, limit) => {
    const started = now();
    while (now() - started < limit) {
      const idle = now() - check.last;
      if (check.waiting.size === 0 && idle >= quiet && (idle >= patience || placeholders() === 0)) return true;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    return false;
  };

  check.look = () => {
    const shown = shownNow();
    const inside = (selector) => shown.flatMap((element) => [...element.querySelectorAll(selector)].filter(visible));
    const start = document.querySelector(".boot-note");
    return {
      landed: location.hash || "#/",
      started: document.body.classList.contains("booted"),
      start_note: start ? start.textContent : "",
      texts: shown.map((element) => element.innerText.trim().length),
      placeholders: placeholders(),
      notices: inside(".notice.bad").map((element) => ({ title: element.querySelector("h3")?.textContent ?? "", body: element.querySelector("p")?.textContent ?? "" })),
      links: [...new Set([...document.querySelectorAll('a[href^="#/"]')].filter(visible).map((link) => link.getAttribute("href")))],
      waiting: [...check.waiting.values()],
    };
  };

  // Goes to an address the way a person does, by changing the address, and waits for the page to go quiet.
  check.visit = async (address, quiet, patience, limit) => {
    check.events = [];
    const moved = new Promise((resolve) => window.addEventListener("hashchange", resolve, { once: true }));
    if (location.hash === address) window.dispatchEvent(new HashChangeEvent("hashchange"));
    else location.hash = address;
    // An address that differs from the one on show only in how it is written changes nothing, so the wait for the change is not open-ended.
    await Promise.race([moved, new Promise((resolve) => setTimeout(resolve, 1000))]);
    check.last = now();
    return check.wait(quiet, patience, limit);
  };

  // What a visit found so far. Asked again for an address that has not gone quiet yet.
  check.wait = async (quiet, patience, limit) => ({ quiet: await check.settle(quiet, patience, limit), events: check.events, ...check.look() });

  // Every address the app itself knows, read from its own lists once it has started: the pages of the rail, the views each page fetches on
  // their first visit, the Toolbox's collections (some with a page of their own), and every tool that has a view built for it, by the
  // address that opens the tool.
  check.addresses = async () => {
    const [{ SPACES }, features, { state }, homes] = await Promise.all([
      import("/assets/app/scripts/catalog.js"), import("/assets/app/scripts/features.js"), import("/assets/scripts/state.js"), import("/assets/app/scripts/tool_homes.js"),
    ]);
    const nodes = [...state.nodes.values()];
    return {
      home: state.boot.home,
      addresses: [
        ...SPACES.map((space) => ({ kind: "page", address: space.hash })),
        ...SPACES.flatMap((space) => Object.keys(features.partLoaders(space.id)).map((part) => ({ kind: "view", address: `#/${space.id}/${encodeURIComponent(part)}` }))),
        ...nodes.filter((node) => node.kind === "group" && homes.inToolbox(node)).map((node) => ({ kind: "collection", address: homes.toolboxHash(node) })),
        ...Object.keys(features.createGuides({})).filter((path) => state.nodes.get(path)?.kind === "command").map((path) => ({ kind: "tool", address: homes.toolboxHash(state.nodes.get(path)) })),
      ],
    };
  };
})();
