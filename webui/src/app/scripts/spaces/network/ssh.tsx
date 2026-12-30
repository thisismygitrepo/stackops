import type { PageProps } from "../../Panel";
import { route, useLoad, useSection } from "../load";
import { restartOffer } from "../../server_restart";
import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { request } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { query } from "../../data";
import { button, copyChip, skeleton } from "../../widgets";
import { failNotice, mark, partHead } from "./kit";
import { AddKey } from "./ssh/add_key";
import { checkTrack, openChecks, passedPills, serviceState, verdictOf } from "./ssh/checks";
import { KeysCard } from "./ssh/keys";
import { PortCard } from "./ssh/port";
import { SetupCard } from "./ssh/setup";
import { API, HASHES, PATHS } from "./words";
import type { Addresses } from "../network";

const TOOLS_API = "/api/network/tools";
const ssh = route(HASHES.ssh);

export function open(_context: AppContext, { preset }: { preset: Preset }, section = "setup") {
  ssh.visit({ section, ...preset });
}

const PLACE = {
  title: "SSH access",
  commands: [PATHS.setup, PATHS.addKey, PATHS.debug, PATHS.changePort],
  about: "Whether other machines can sign in to this one over SSH: the server, the checks it has to pass, and the public keys that are allowed in.",
  ideas: ["Why can't my other machine sign in here?"],
};

const readKeys = (signal: AbortSignal) => request<Wire.KeysOverview>("GET", `${API}/ssh/keys`, undefined, signal);
const readPlan = (signal: AbortSignal) => request<Wire.SetupPlan>("GET", `${API}/ssh/setup`, undefined, signal);
const readPort = (signal: AbortSignal) => request<Wire.SshPort>("GET", `${TOOLS_API}/ssh-port`, undefined, signal);
async function readChecks(_: AbortSignal, fresh: boolean) {
  const [result, address] = await Promise.all([
    query<Wire.SSHDebugResult>([...PATHS.debug.split(" "), "--json"], fresh),
    query<Addresses>([...PATHS.address.split(" "), "--json"]).catch(() => null),
  ]);
  if (!result.json) throw new Error("The SSH checks returned no result.");
  return { result: result.json, address: address?.json?.lan?.ipv4_address ?? "" };
}

export function Page({ context, rest }: PageProps) {
  const { activity, tools } = context;
  const preset = ssh.usePreset();
  const section = rest[0] ?? preset.section;
  const keys = useLoad(readKeys);
  const plan = useLoad(readPlan);
  const port = useLoad(readPort);
  const checks = useLoad(readChecks);
  const keyRef = useSection(section, "keys", !!keys.data);
  const setupRef = useSection(section, "setup", !!plan.data);
  const portRef = useSection(section, "port", !!port.data && !checks.loading);
  const error = keys.error ?? plan.error ?? checks.error;
  const refresh = () => {
    keys.refresh();
    plan.refresh();
    port.refresh();
    checks.refresh();
  };
  const { result, address = "" } = checks.data ?? {};
  const user = keys.data?.user ?? "";
  const listensOn = port.data?.ports[0];
  const verdict = result && verdictOf(result);
  const openChecksList = result && openChecks(result.checks);
  return (
    <div className={"network-part network-ssh" + (checks.loading ? " loading" : "")}>
      {partHead({
        title: "SSH access",
        lede: "Whether other machines can sign in to this one over SSH, whose keys are allowed, and how to switch it on.",
        actions: (
          <>
            {agentButton(activity, PLACE)}
            {button({ label: "Check again", glyph: "refresh", title: "Reads this machine once more", onclick: refresh })}
            {button({
              label: "All options",
              glyph: "sliders",
              title: "The add-a-key command's own form, which can also put a key on another machine",
              onclick: () => tools.open(PATHS.addKey, { plain: true }),
            })}
          </>
        ),
      })}
      {error && failNotice(error, refresh)}
      <section className="network-hero">
        {verdict && result ? (
          <>
            <div className={"network-hero-top " + verdict.tone}>
              {mark(verdict.tone, verdict.glyph)}
              <div className="network-hero-text">
                <h2>{verdict.title}</h2>
                <p>{verdict.body}</p>
                {!result.summary.has_errors && user && address && (
                  <p className="network-hero-hint">
                    From another machine on this network:{" "}
                    {copyChip(`ssh ${listensOn && listensOn !== 22 ? `-p ${listensOn} ` : ""}${user}@${address}`)}
                  </p>
                )}
              </div>
              {serviceState(result.checks) !== "on" &&
                plan.data &&
                !plan.data.blocker &&
                button({
                  label: "See how to switch it on",
                  glyph: "power",
                  tone: serviceState(result.checks) === "off" ? "primary" : "plain",
                  onclick: () => setupRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }),
                })}
            </div>
            {checkTrack(result.checks)}
          </>
        ) : (
          checks.loading && skeleton(1, "card")
        )}
      </section>
      {openChecksList && result && (
        <div className="network-ssh-problems">
          {openChecksList}
          <div className="project-facts">{passedPills(result.checks)}</div>
        </div>
      )}
      <div className="network-grid">
        {keys.data ? (
          <>
            <KeysCard activity={activity} overview={keys.data} />
            <AddKey ref={keyRef} overview={keys.data} onAdded={refresh} />
          </>
        ) : (
          keys.loading && skeleton(2, "card")
        )}
      </div>
      {plan.data && <SetupCard activity={activity} ref={setupRef} plan={plan.data} checks={result?.checks} />}
      {port.error ? (
        <section className="network-card network-sshport">
          {port.error.message}
          {restartOffer()}
        </section>
      ) : (
        port.data && <PortCard context={context} ref={portRef} reading={port.data} reach={{ user, address }} preset={preset} />
      )}
    </div>
  );
}
