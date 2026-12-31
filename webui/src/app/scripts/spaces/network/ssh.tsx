import type { PageProps } from "../../Panel";
import { route, useLoad, useProbe, useSection } from "../load";
import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { request } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { query } from "../../data";
import { refreshButton } from "../../space_kit";
import { copyChip, skeleton } from "../../widgets";
import { failNotice, mark, partHead } from "./kit";
import { AddKey } from "./ssh/add_key";
import { checkDetails, checkTrack, serviceState, verdictOf } from "./ssh/checks";
import { KeysCard } from "./ssh/keys";
import { PortCard } from "./ssh/port";
import { SetupCard } from "./ssh/setup";
import { API, HASHES, PATHS } from "./words";
import type { Addresses } from "../network";

const TOOLS_API = "/api/network/tools";
const STANDARD_PORT = 22;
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
  const { activity } = context;
  const preset = ssh.usePreset();
  const section = rest[0] ?? preset.section;
  const keys = useLoad(readKeys);
  const plan = useLoad(readPlan);
  const port = useLoad(readPort);
  const checks = useLoad(readChecks);
  const { result, address = "" } = checks.data ?? {};
  const user = keys.data?.user ?? "";
  const listensOn = port.data?.ports[0] ?? STANDARD_PORT;
  const service = result && serviceState(result.checks);
  // Where the checks cannot say whether SSH is on, a knock on its port can: it needs no rights at all.
  const knock = useProbe(service === "unknown" && !result?.summary.has_errors ? listensOn : null, 0, (number, signal) =>
    request<Wire.PortProbe>("GET", `${TOOLS_API}/port?port=${number}`, undefined, signal),
  )?.data;
  const answers = knock?.port === listensOn ? knock.listening : undefined;
  const standing = service === "unknown" && answers !== undefined ? (answers ? "on" : "off") : service;
  const keyRef = useSection(section, "keys", !!keys.data);
  const setupRef = useSection(section, "setup", !!plan.data && !checks.loading);
  const portRef = useSection(section, "port", !!port.data && !checks.loading);
  const error = keys.error ?? plan.error ?? checks.error;
  const refresh = () => {
    keys.refresh();
    plan.refresh();
    port.refresh();
    checks.refresh();
  };
  const verdict = result && verdictOf(result, answers);
  // Switching SSH on is the next thing to do while it is off, so it comes first then. Once it is on there is nothing left for it to do,
  // and it shows only to someone who asked for it by name.
  // While the checks have not said how SSH stands, it is not offered either: a failed reading is no reason to switch anything on.
  const setup = plan.data && ((result && standing !== "on") || section === "setup") && (
    <SetupCard activity={activity} ref={setupRef} plan={plan.data} standing={standing} />
  );
  return (
    <div className={"network-part network-ssh" + (checks.loading ? " loading" : "")}>
      {partHead({
        title: "SSH access",
        lede: "Whether other machines can sign in to this one, and whose keys are allowed.",
        actions: [agentButton(activity, PLACE), refreshButton(refresh)],
      })}
      {error && failNotice(error, refresh, "SSH access could not be read")}
      {(checks.loading || (verdict && result)) && (
        <section className="network-hero">
          {verdict && result ? (
            <>
              <div className={"network-hero-top " + verdict.tone}>
                {mark(verdict.tone, verdict.glyph)}
                <div className="network-hero-text">
                  <h2>{verdict.title}</h2>
                  <p>{verdict.body}</p>
                  {standing === "on" && !result.summary.has_errors && user && address && (
                    <p className="network-hero-hint">
                      From another machine on this network:{" "}
                      {copyChip(`ssh ${listensOn !== STANDARD_PORT ? `-p ${listensOn} ` : ""}${user}@${address}`)}
                    </p>
                  )}
                </div>
              </div>
              {checkTrack(result.checks)}
            </>
          ) : (
            skeleton(1, "card")
          )}
        </section>
      )}
      {result && checkDetails(result.checks)}
      {standing === "off" && setup && <div className="network-ssh-first">{setup}</div>}
      <div className="network-grid">
        {keys.data ? (
          <>
            <KeysCard activity={activity} overview={keys.data} />
            <AddKey ref={keyRef} activity={activity} overview={keys.data} remote={preset.remote} onAdded={refresh} />
          </>
        ) : (
          keys.loading && skeleton(2, "card")
        )}
      </div>
      {standing !== "off" && setup}
      {port.error
        ? section === "port" && failNotice(port.error, port.refresh, "The SSH port could not be read")
        : port.data &&
          (port.data.supported || section === "port") && (
            <PortCard context={context} ref={portRef} reading={port.data} reach={{ user, address }} preset={preset} />
          )}
    </div>
  );
}
