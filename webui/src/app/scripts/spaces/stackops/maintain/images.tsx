import { useEffect, useState, useRef } from "react";
import { asError } from "../../../../../scripts/state";
import type * as W from "../../../../../api/contracts";
import type { AppContext, Preset } from "../../../context";
import { toast } from "../../../../../scripts/dom";
import { confirmAction } from "../../../overlays";
import { button, callout, keyValue, notice, pathChip, pill, skeleton } from "../../../widgets";
import { formatBytes, humanize } from "../../../words";
import { runStrip, type Runner, type RunResult } from "./run";
import { useSignIn, SignIn } from "./signin";
import { Segments } from "../../../controls";
import { DOCKER_APP, DOCKER_TOOL, readDocker, readSignIns, checkSignIn, lines, sectionTitle, since, small } from "./words";

const KEY = "images";
const PATH = DOCKER_TOOL.join(" ");
const LABELS: Record<string, string> = { slim: "Slim", ai: "AI" };
const labelOf = (variant: string) => LABELS[variant] ?? humanize(variant);

// Docker images: which of the variants to build, whether docker is there and running, the image this machine already holds, and publishing
// as a step of its own that names the registry account before it asks. Building is the command as it is; publishing adds its switch and
// the names that pick the sign-in out of the vault.

interface Props {
  tools: AppContext["tools"];
  runner: Runner;
  state: W.BenchState;
  preset: Preset;
}
export function Images({ tools, runner, state, preset }: Props) {
  const [variant, setVariant] = useState(preset.variant ?? "");
  const [docker, setDocker] = useState<W.DockerView>();
  const [listing, setListing] = useState<W.SignInList>();
  const [failure, setFailure] = useState("");
  const [preparing, setPreparing] = useState(false);
  const pending = useRef<AbortController>(null);
  const active = useRef(false);
  const signIn = useSignIn(listing, preset);
  const { check } = signIn;
  const busy = preparing || runner.busy;

  async function refreshDocker() {
    if (!active.current) return;
    pending.current?.abort();
    const { signal } = (pending.current = new AbortController());
    setFailure("");
    try {
      const [next, entries] = await Promise.all([readDocker(signal), readSignIns(signal)]);
      if (!signal.aborted) {
        setDocker(next);
        setListing(entries);
        return next;
      }
    } catch (cause) {
      if (!signal.aborted) setFailure(asError(cause).message);
    }
  }

  useEffect(() => {
    active.current = true;
    void refreshDocker();
    return () => {
      active.current = false;
      pending.current?.abort();
    };
  }, [state]);

  const imageOf = (docker: W.DockerView) => docker.images.find((image: W.ImageView) => image.variant === variant) ?? docker.images[0];
  const snapshot = (docker: W.DockerView) => ({ ...imageOf(docker) });
  function tell(before: W.ImageView, after: W.ImageView, run: RunResult) {
    const built =
      after.built_at && after.built_at !== before.built_at
        ? `${after.image} was built, ${formatBytes(after.size)}.`
        : after.built_at
          ? `${after.image} on this machine is still the one from before.`
          : `There is no ${after.image} on this machine.`;
    return `${built}${run.publishedAs && run.exitCode === 0 ? ` It was pushed as ${run.publishedAs}.` : ""}`;
  }

  async function build(publish: boolean) {
    if (busy) return;
    setPreparing(true);
    try {
      const docker = await refreshDocker();
      if (!docker) return;
      const image = imageOf(docker);
      if (!docker.answering || !docker.shell || !image.recipe_exists || !docker.script_exists) return;
      const choice = { ...signIn.choice, name: signIn.choice.name.trim() };
      let publishedAs = "";
      if (publish) {
        const signal = pending.current!.signal;
        const check = await checkSignIn(choice, signal);
        if (check?.standing !== "ready") return;
        const name = image.image.split(":")[0];
        publishedAs = `${check.account}/${name}`;
        const where = {
          hub: "Docker Hub",
          entry: "the registry the vault entry names",
          environment: "the registry named in this machine's environment",
        }[check.registry];
        const sure = await confirmAction({
          title: `Publish ${image.image}?`,
          body: `This builds ${image.image} again from scratch, signs in to ${where} as ${check.account} with the token from your vault, and pushes it${check.registry === "hub" ? "" : " there"} as ${publishedAs}:latest and ${publishedAs}:${docker.dated_tag}. Whoever pulls from that account gets this build, and this page cannot take a push back.`,
          confirm: "Build and publish",
          tone: "danger",
        });
        if (!sure || signal.aborted) return;
      }
      const named = [
        ["--docker-login-name", choice.name],
        ["--docker-account-name", choice.account],
        ["--docker-secret-name", choice.secret],
        ["--docker-token-key", choice.key],
      ];
      await runner.start({
        key: KEY,
        title: `${publish ? "Publish" : "Build"} ${image.image}`,
        emoji: "🧱",
        interactive: false,
        publishedAs,
        arguments: [...DOCKER_TOOL, image.variant, ...(publish ? ["--publish", ...named.filter(([, value]) => value).flat()] : [])],
        running: publish ? `Building and publishing ${image.image}` : `Building ${image.image}`,
        before: snapshot(docker),
        after: async () => {
          const next = await refreshDocker();
          return next ? snapshot(next) : null;
        },
        tell,
      });
    } catch (cause) {
      const error = asError(cause);
      if (error.name !== "AbortError") toast(error.message);
    } finally {
      setPreparing(false);
    }
  }

  function trouble(docker: W.DockerView, image: W.ImageView) {
    if (!docker.installed) {
      return callout({
        tone: "bad",
        title: "Docker is not installed",
        text: "An image is built by the docker program, and this machine has none.",
        extra: (
          <a className="btn small" href={DOCKER_APP}>
            <span>Find Docker in Apps</span>
          </a>
        ),
      });
    }
    if (!docker.answering) {
      return callout({
        tone: "warn",
        title: "Docker is installed, but its engine is not answering",
        text: `${docker.trouble ? `Docker said: ${docker.trouble} ` : ""}Start Docker Desktop, or whichever engine you use, then check again.`,
        extra: button({
          label: "Check again",
          glyph: "refresh",
          small: true,
          onclick: () => refreshDocker().catch((error: Error) => toast(error.message)),
        }),
      });
    }
    if (!docker.shell)
      return callout({
        tone: "bad",
        title: "This machine has no bash",
        text: "The command builds the image with a bash script from the source folder. Install bash, as Git for Windows or WSL do, and check again.",
      });
    if (!docker.script_exists)
      return callout({
        tone: "bad",
        title: "The folder has no build script",
        text: "The command runs jobs/shell/docker_build_and_publish.sh from the source folder, and that file is missing.",
      });
    return (
      !image.recipe_exists &&
      callout({
        tone: "bad",
        title: `There is no recipe for ${labelOf(image.variant)}`,
        text: `The command builds from ${image.recipe}, and the folder has no such file.`,
      })
    );
  }

  function content(docker: W.DockerView, listing: W.SignInList) {
    const image = imageOf(docker);
    const problem = trouble(docker, image);
    const parent = docker.images.find(other => other !== image && image.base.endsWith(`/${other.image}`));
    const name = image.image.split(":")[0];
    const blocked = check?.standing !== "ready" || !!problem;
    return (
      <>
        <div className="stackops-maintain-images-above">
          {problem}
          {runStrip(runner, KEY)}
        </div>
        <div className={`stackops-maintain-image-grid${problem ? " off" : ""}`}>
          <div className="stackops-maintain-card">
            <div className="stackops-maintain-variant">
              <h4>Which image</h4>
              <Segments
                chosen={image.variant}
                onPick={setVariant}
                options={docker.images.map(item => [item.variant, labelOf(item.variant)] as const)}
              />
            </div>
            {keyValue([
              ["Image", <code>{image.image}</code>],
              [
                "On this machine",
                !docker.answering
                  ? "Docker has to answer to say"
                  : image.built_at
                    ? lines(<span>Built {since(image.built_at)}</span>, small(formatBytes(image.size)))
                    : "Not built yet",
              ],
              ["Recipe", pathChip(`${state.folder}/${image.recipe}`)],
              [
                "Starts from",
                image.base &&
                  lines(
                    <code>{image.base}</code>,
                    parent &&
                      small(
                        `That is the published ${labelOf(parent.variant)} image. Publish ${labelOf(parent.variant)} first for this one to pick up new code.`,
                      ),
                  ),
              ],
            ])}
            <p className="stackops-maintain-note">
              {image.built_at ? "Removes the image from before and builds" : "Builds"} it from the folder as it is now, without the cache. That takes
              a few minutes.
            </p>
            {button({
              label: image.built_at ? `Build ${image.image} again` : `Build ${image.image}`,
              glyph: "cube",
              tone: "primary",
              disabled: busy || !!problem,
              onclick: () => build(false),
            })}
          </div>
          <div className={`stackops-maintain-card stackops-maintain-publish${blocked ? " blocked" : ""}`}>
            <h4>
              <span>Publish it</span>
              <span className="pill bad">Pushes to a registry</span>
            </h4>
            <SignIn tools={tools} listing={listing} {...signIn} />
            {check?.standing === "ready" && (
              <p className="stackops-maintain-note">
                Builds the image first, then pushes it{check.registry === "hub" ? "" : " to that registry"} as{" "}
                <code>
                  {check.account}/{name}:latest
                </code>{" "}
                and{" "}
                <code>
                  {check.account}/{name}:{docker.dated_tag}
                </code>
                .
              </p>
            )}
            {button({ label: "Build and publish", glyph: "share", tone: "danger", disabled: busy || blocked, onclick: () => build(true) })}
          </div>
        </div>
      </>
    );
  }

  const status = (
    <span className="stackops-maintain-docker-status">
      {!failure &&
        (!docker ? (
          <span className="pill stackops-maintain-asking">
            <i className="ring" />
            Asking docker
          </span>
        ) : docker.answering ? (
          pill(`Docker ${docker.version} is running`, "good")
        ) : (
          pill(docker.installed ? "Docker is not answering" : "Docker is not installed", docker.installed ? "warn" : "bad")
        ))}
    </span>
  );
  return (
    <section className="stackops-maintain-section" id="stackops-maintain-images">
      {sectionTitle(
        "Docker images",
        "Build StackOps into an image on this machine. Pushing it to a registry is the second button, and it asks first.",
        status,
        button({
          label: "All options",
          glyph: "sliders",
          small: true,
          tone: "ghost",
          title: "The build command's own form, with every way it has to pick a sign-in",
          onclick: () => tools.open(PATH, { plain: true, preset: { variant: docker ? imageOf(docker).variant : variant } }),
        }),
      )}
      <div className="stackops-maintain-images-body">
        {failure ? (
          notice({
            glyph: "alert",
            tone: "bad",
            title: "Docker could not be asked",
            body: failure,
            action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refreshDocker }),
          })
        ) : docker && listing ? (
          content(docker, listing)
        ) : (
          <div className="stackops-maintain-images-waiting">{skeleton(2, "card")}</div>
        )}
      </div>
    </section>
  );
}
