import { useRead } from "../../use_read";
import type * as Wire from "../../../../api/contracts";
import type { AppContext } from "../../context";
import { button, copyChip, glyphTile, notice, pill, skeleton } from "../../widgets";
import { formatBytes, plural } from "../../words";
import { readCloudReach } from "./tools_api";
import { CLOUD_PROBLEMS, cloudKind } from "./tools_words";

// The way forward for a machine with no cloud to upload to: a tool to open, a page to go to, or a command to run in a terminal.
type CloudContext = { tools: AppContext["tools"]; sheet: { close(): void } };

function problemNotice(cloud: Wire.CloudState, { tools, sheet }: CloudContext) {
  const problem = CLOUD_PROBLEMS[cloud.problem!];
  const action =
    problem.tool && problem.action ? (
      button({ label: problem.action, glyph: "sliders", tone: "primary", onclick: () => (sheet.close(), tools.open(problem.tool!)) })
    ) : problem.hash ? (
      <a className="btn primary" href={problem.hash}>
        <span>{problem.action}</span>
      </a>
    ) : (
      problem.command && (
        <div className="sec-cloud-command">
          <span>Run this in a terminal</span>
          {copyChip(problem.command)}
        </div>
      )
    );
  return notice({ glyph: "plug", title: problem.title, body: cloud.detail ? `${problem.body} ${cloud.detail}` : problem.body, action });
}

// The cloud an upload goes to, as a card: its name and the service behind it at once, then whether it answers and how full it is, which is
// asked over the network and filled in when it arrives. A machine with no cloud set up gets the reason and the way to set one up in its place.
// `onState` hears what this machine has, and null for a reading that failed.

export function CloudCard({ tools, sheet, cloud, error, retry }: CloudContext & { cloud?: Wire.CloudState; error?: Error; retry(): void }) {
  return (
    <div className="sec-cloud">
      {error ? (
        notice({
          glyph: "alert",
          tone: "bad",
          title: "The cloud settings didn't load",
          body: error.message,
          action: button({ label: "Try again", glyph: "refresh", small: true, onclick: retry }),
        })
      ) : !cloud ? (
        skeleton(1, "row")
      ) : cloud.problem ? (
        problemNotice(cloud, { tools, sheet })
      ) : (
        <Reach cloud={cloud} />
      )}
    </div>
  );
}

function Reach({ cloud }: { cloud: Wire.CloudState }) {
  const { data: found, error } = useRead(readCloudReach);
  const share = found && found.total && found.free !== null ? (found.used ?? found.total - found.free) / found.total : 0;
  const mark = error
    ? pill("Not checked", "warn")
    : !found
      ? pill("Checking", "accent")
      : found.reachable
        ? pill("Answering", "good")
        : pill("Not answering", "bad");
  const space = (
    <div className="sec-cloud-space">
      {error ? (
        <span className="sec-cloud-detail bad">{error.message}</span>
      ) : (
        found &&
        (!found.reachable ? (
          <span className="sec-cloud-detail bad">{found.detail || "It gave no reason."}</span>
        ) : found.total === null || found.free === null ? (
          <span className="sec-cloud-detail">This service does not say how full it is.</span>
        ) : (
          <>
            <span className="sec-meter" title={formatBytes(found.used ?? found.total - found.free) + " used"}>
              <i className={share > 0.9 ? "full" : "go"} style={{ "--share": Math.min(share, 1) } as React.CSSProperties} />
            </span>
            <span className="sec-cloud-detail">
              {formatBytes(found.free)} free of {formatBytes(found.total)}
            </span>
          </>
        ))
      )}
    </div>
  );
  return (
    <div className="sec-cloud-card">
      {glyphTile("globe", 200, 40)}
      <div className="sec-cloud-text">
        <strong>{cloud.name}</strong>
        <span>
          {[cloudKind(cloud.kind), cloud.remotes > 1 && `the one chosen out of ${plural(cloud.remotes, "cloud account")}`].filter(Boolean).join(", ")}
        </span>
        {space}
      </div>
      <span className="sec-cloud-mark">{mark}</span>
    </div>
  );
}
