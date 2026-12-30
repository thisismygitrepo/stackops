import { asError } from "../../../../../scripts/state";
import type * as W from "../../../../../api/contracts";
import type { AppContext, Preset } from "../../../context";
import { h, toast } from "../../../../../scripts/dom";
import { confirmAction } from "../../../overlays";
import { button, callout, keyValue, notice, pathChip, pill, segmented, skeleton } from "../../../widgets";
import { formatBytes, humanize } from "../../../words";
import { runStrip, type Runner, type RunResult } from "./run";
import { createSignIn } from "./signin";
import { DOCKER_APP, DOCKER_TOOL, lines, sectionTitle, since, small } from "./words";

import type { Bench } from "../maintain";

const KEY = "images";
const PATH = DOCKER_TOOL.join(" ");
const LABELS: Record<string, string> = { slim: "Slim", ai: "AI" };
const labelOf = (variant: string) => LABELS[variant] ?? humanize(variant);

// Docker images: which of the variants to build, whether docker is there and running, the image this machine already holds, and publishing
// as a step of its own that names the registry account before it asks. Building is the command as it is; publishing adds its switch and
// the names that pick the sign-in out of the vault.
export function createImages({ tools, runner, read, refreshDocker }: { tools: AppContext["tools"]; runner: Runner; read: () => Bench; refreshDocker: () => Promise<W.DockerView> }) {
  let variant = "";
  let picker: ReturnType<typeof segmented<string>> | null = null;
  const signIn = createSignIn({ tools, onChange: () => paint() });
  const status = h("span", { class: "stackops-maintain-docker-status" });
  // The card that publishes is built once and only its words change: drawing it again would take the keyboard out of the box being typed in.
  const waiting = h("div", { class: "stackops-maintain-images-waiting" }, skeleton(2, "card"));
  const above = h("div", { class: "stackops-maintain-images-above" });
  const imageCard = h("div", { class: "stackops-maintain-card" });
  const pushNote = h("p", { class: "stackops-maintain-note" });
  const push = button({ label: "Build and publish", glyph: "share", tone: "danger", onclick: () => build(true) });
  const publishCard = h("div", { class: "stackops-maintain-card stackops-maintain-publish" }, h("h4", {}, h("span", { text: "Publish it" }), h("span", { class: "pill bad", text: "Pushes to a registry" })), signIn.element, pushNote, push);
  const grid = h("div", { class: "stackops-maintain-image-grid", hidden: true }, imageCard, publishCard);
  const body = h("div", { class: "stackops-maintain-images-body" }, waiting, above, grid);
  const element = h(
    "section",
    { class: "stackops-maintain-section", id: "stackops-maintain-images" },
    sectionTitle(
      "Docker images", "Build StackOps into an image on this machine. Pushing it to a registry is the second button, and it asks first.", status,
      button({ label: "All options", glyph: "sliders", small: true, tone: "ghost", title: "The build command's own form, with every way it has to pick a sign-in", onclick: () => tools.open(PATH, { plain: true, preset: { variant } }) }),
    ),
    body,
  );

  const imageOf = (docker: W.DockerView) => docker.images.find((image: W.ImageView) => image.variant === variant) ?? docker.images[0];
  const snapshot = (docker: W.DockerView) => ({ ...imageOf(docker) });
  function tell(before: W.ImageView, after: W.ImageView, run: RunResult) {
    const built = after.built_at && after.built_at !== before.built_at ? `${after.image} was built, ${formatBytes(after.size)}.` : after.built_at ? `${after.image} on this machine is still the one from before.` : `There is no ${after.image} on this machine.`;
    return `${built}${run.publishedAs && run.exitCode === 0 ? ` It was pushed as ${run.publishedAs}.` : ""}`;
  }

  async function build(publish: boolean) {
    if (runner.busy()) return;
    try {
      const docker = await refreshDocker();
      const image = imageOf(docker);
      if (!docker.answering || !docker.shell || !image.recipe_exists || !docker.script_exists) return;
      const choice = signIn.choice();
      let publishedAs = "";
      if (publish) {
        await signIn.verify();
        const check = signIn.check();
        if (check?.standing !== "ready") return;
        const name = image.image.split(":")[0];
        publishedAs = `${check.account}/${name}`;
        const where = { hub: "Docker Hub", entry: "the registry the vault entry names", environment: "the registry named in this machine's environment" }[check.registry];
        const sure = await confirmAction({
          title: `Publish ${image.image}?`,
          body: `This builds ${image.image} again from scratch, signs in to ${where} as ${check.account} with the token from your vault, and pushes it${check.registry === "hub" ? "" : " there"} as ${publishedAs}:latest and ${publishedAs}:${docker.dated_tag}. Whoever pulls from that account gets this build, and this page cannot take a push back.`,
          confirm: "Build and publish", tone: "danger",
        });
        if (!sure) return;
      }
      const named = [["--docker-login-name", choice.name], ["--docker-account-name", choice.account], ["--docker-secret-name", choice.secret], ["--docker-token-key", choice.key]];
      await runner.start({
        key: KEY, title: `${publish ? "Publish" : "Build"} ${image.image}`, emoji: "🧱", interactive: false, publishedAs,
        arguments: [...DOCKER_TOOL, image.variant, ...(publish ? ["--publish", ...named.filter(([, value]) => value).flat()] : [])],
        running: publish ? `Building and publishing ${image.image}` : `Building ${image.image}`,
        before: snapshot(docker), after: async () => snapshot(await refreshDocker()), tell,
      });
    } catch (cause) {
      const error = asError(cause);
      toast(error.message);
    }
  }

  function trouble(docker: W.DockerView, image: W.ImageView) {
    if (!docker.installed) {
      return callout({ tone: "bad", title: "Docker is not installed", text: "An image is built by the docker program, and this machine has none.", extra: h("a", { class: "btn small", href: DOCKER_APP }, h("span", { text: "Find Docker in Apps" })) });
    }
    if (!docker.answering) {
      return callout({
        tone: "warn", title: "Docker is installed, but its engine is not answering", text: `${docker.trouble ? `Docker said: ${docker.trouble} ` : ""}Start Docker Desktop, or whichever engine you use, then check again.`,
        extra: button({ label: "Check again", glyph: "refresh", small: true, onclick: () => refreshDocker().catch((error: Error) => toast(error.message)) }),
      });
    }
    if (!docker.shell) return callout({ tone: "bad", title: "This machine has no bash", text: "The command builds the image with a bash script from the source folder. Install bash, as Git for Windows or WSL do, and check again." });
    if (!docker.script_exists) return callout({ tone: "bad", title: "The folder has no build script", text: "The command runs jobs/shell/docker_build_and_publish.sh from the source folder, and that file is missing." });
    return !image.recipe_exists && callout({ tone: "bad", title: `There is no recipe for ${labelOf(image.variant)}`, text: `The command builds from ${image.recipe}, and the folder has no such file.` });
  }

  function paint() {
    const { state, docker, failures } = read();
    waiting.hidden = Boolean(failures.docker) || Boolean(state && docker);
    grid.hidden = Boolean(failures.docker) || !state || !docker;
    if (failures.docker) {
      status.replaceChildren();
      return above.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "Docker could not be asked", body: failures.docker, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => refreshDocker().catch(() => {}) }) }));
    }
    if (!state || !docker) {
      status.replaceChildren(h("span", { class: "pill stackops-maintain-asking" }, h("i", { class: "ring" }), "Asking docker"));
      return above.replaceChildren();
    }
    if (!picker) {
      picker = segmented(docker.images.map((image: W.ImageView) => [image.variant, labelOf(image.variant)]), (picked) => {
        variant = picked;
        paint();
      });
    }
    const image = imageOf(docker);
    variant = image.variant;
    picker.set(variant);
    status.replaceChildren(docker.answering ? pill(`Docker ${docker.version} is running`, "good") : pill(docker.installed ? "Docker is not answering" : "Docker is not installed", docker.installed ? "warn" : "bad"));
    const problem = trouble(docker, image);
    const busy = runner.busy();
    const parent = docker.images.find((other) => other !== image && image.base.endsWith(`/${other.image}`));
    const check = signIn.check();
    const name = image.image.split(":")[0];
    const go = button({ label: image.built_at ? `Build ${image.image} again` : `Build ${image.image}`, glyph: "cube", tone: "primary", onclick: () => build(false) });
    go.disabled = busy || Boolean(problem);
    push.disabled = busy || Boolean(problem) || check?.standing !== "ready";
    above.replaceChildren(...[problem, runStrip(runner, KEY)].filter(node => !!node));
    grid.classList.toggle("off", Boolean(problem));
    imageCard.replaceChildren(
      h("div", { class: "stackops-maintain-variant" }, h("h4", { text: "Which image" }), picker.element),
      keyValue([
        ["Image", h("code", { text: image.image })],
        ["On this machine", !docker.answering ? "Docker has to answer to say" : image.built_at ? lines(h("span", {}, "Built ", since(image.built_at)), small(formatBytes(image.size))) : "Not built yet"],
        ["Recipe", pathChip(`${state.folder}/${image.recipe}`)],
        ["Starts from", image.base && lines(h("code", { text: image.base }), parent && small(`That is the published ${labelOf(parent.variant)} image. Publish ${labelOf(parent.variant)} first for this one to pick up new code.`))],
      ]),
      h("p", { class: "stackops-maintain-note", text: `${image.built_at ? "Removes the image from before and builds" : "Builds"} it from the folder as it is now, without the cache. That takes a few minutes.` }),
      go,
    );
    publishCard.classList.toggle("blocked", check?.standing !== "ready" || Boolean(problem));
    pushNote.hidden = check?.standing !== "ready";
    if (check?.standing === "ready") {
      pushNote.replaceChildren(`Builds the image first, then pushes it${check.registry === "hub" ? "" : " to that registry"} as `, h("code", { text: `${check.account}/${name}:latest` }), " and ", h("code", { text: `${check.account}/${name}:${docker.dated_tag}` }), ".");
    }
  }

  return {
    element, paint,
    adoptSignIns: (listing: W.SignInList) => signIn.adopt(listing),
    // What whoever opened the build tool asked for, by the command's parameter names.
    preset(given: Preset) {
      if (typeof given.variant === "string") variant = given.variant;
      if (["docker_login_name", "docker_account_name", "docker_secret_name", "docker_token_key"].some((name: string) => typeof given[name] === "string")) {
        signIn.preset({ name: given.docker_login_name, account: given.docker_account_name, secret: given.docker_secret_name, key: given.docker_token_key });
      }
      paint();
    },
  };
}
