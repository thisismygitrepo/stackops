import { useState, type CSSProperties } from "react";
import type { AssetGroup, AssetSet, AssetsState } from "../../../../api/contracts";
import { Icon, tildify, toast } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { confirmAction } from "../../overlays";
import { plural } from "../../words";
import type { PartProps } from "../home";
import { countsLine, differsBy, FolderRow, StandingBar, totalOf, type CountKey } from "./assets/rows";
import { Button, Search, Segments } from "../../controls";
import { Header, Path, Retry } from "./controls";
import { assets, useReading } from "./model";
import { Emoji } from "./overview";
import { ASSETS_HASH, ASSET_SETS } from "./words";

const TOOL_PATH = "devops config copy-assets";
const PLACE = { commands: [TOOL_PATH] };
const FILTERS = [["differs", "Different"], ["changed", "Changed here"], ["missing", "Not copied"], ["extra", "Only here"], ["all", "All"]] as const;
type Filter = typeof FILTERS[number][0];
const fits = (group: AssetGroup, filter: Filter) => filter === "all" || (filter === "differs" ? differsBy(group) > 0 : group[filter] > 0);

export function open() {
  location.hash = ASSETS_HASH;
}

// The settings folders, the ones that differ from what StackOps ships first. While every folder matches there is nothing to tell apart, so one
// line says so and the list is opened only on request.
function Folders({ groups }: { groups: AssetGroup[] }) {
  const differing = groups.filter((group) => differsBy(group) > 0).length;
  const [filter, setFilter] = useState<Filter>("differs");
  const [everything, setEverything] = useState(false);
  const [typed, setTyped] = useState("");
  const [opened] = useState(() => new Set<string>());
  const term = typed.trim().toLowerCase();
  const chosen: Filter = differing ? filter : "all";
  const shown = groups.filter((group) => {
    if (!fits(group, chosen)) return false;
    return !term || [group.name || "top level", ...group.changed_names, ...group.missing_names, ...group.extra_names].join(" ").toLowerCase().includes(term);
  }).sort((left, right) => differsBy(right) - differsBy(left) || left.name.localeCompare(right.name));
  // A filter that would show nothing is left out, apart from the one in use.
  const options = FILTERS.map(([id, label]) => [id, label, groups.filter((group) => fits(group, id)).length] as const)
    .filter(([id, , count]) => id === "all" || id === "differs" || id === chosen || count > 0)
    .map(([id, label, count]) => [id, `${label} · ${count}`] as const);
  const head = (
    <div className="section-head">
      <h2>Settings, folder by folder</h2>
      <span className="count">{differing ? `${differing} of ${plural(groups.length, "folder")} ${differing === 1 ? "differs" : "differ"}` : plural(groups.length, "folder")}</span>
    </div>
  );
  if (!differing && !everything)
    return (
      <section className="block">
        {head}
        <div className="settings-assets-same">
          <Icon name="check" size={17} />
          <p>Every folder matches what StackOps ships.</p>
          <span className="spacer" />
          <Button small onClick={() => setEverything(true)}>Show all {groups.length}</Button>
        </div>
      </section>
    );
  return (
    <section className="block">
      {head}
      <div className="table-bar settings-assets-barrow">
        {differing > 0 && <Segments options={options} chosen={chosen} onPick={setFilter} />}
        <Search label="Search folders" text={typed} change={setTyped} />
      </div>
      <div className="settings-assets-list">
        {shown.map((group) => <FolderRow key={group.name} group={group} opened={opened} />)}
        {!shown.length && (
          <div className="notice">
            <h3>No folder matches</h3>
            <p>Try a different word, or show every folder.</p>
            <Button small onClick={() => { setFilter("all"); setTyped(""); }}>Show all folders</Button>
          </div>
        )}
      </div>
    </section>
  );
}

export default function PackagedFiles({ context }: PartProps) {
  const { activity } = context;
  const { value, failure, loading } = useReading(assets);
  async function copy(set: AssetSet, value: AssetsState) {
    const words = ASSET_SETS[set.id];
    const total = (key: CountKey) => totalOf(set.groups, key);
    const place = tildify(set.target, state.boot.home);
    const lost = total("changed") + total("extra");
    const profiles = value.old_profile_lines.map((path) => tildify(path, state.boot.home)).join(" and ");
    const body = set.replaces
      ? [
          set.on_machine ? `StackOps removes ${place} and puts its ${plural(total("offered"), "packaged file")} there.` : `StackOps creates ${place} and puts its ${plural(total("offered"), "packaged file")} there.`,
          total("changed") > 0 && `${plural(total("changed"), "file")} changed on this machine ${total("changed") === 1 ? "goes" : "go"} back to the packaged version.`,
          total("extra") > 0 && `${plural(total("extra"), "file")} that ${total("extra") === 1 ? "is" : "are"} only on this machine ${total("extra") === 1 ? "is" : "are"} deleted.`,
          lost > 0 ? "There is no undo." : set.on_machine && "Nothing in that folder differs from what StackOps ships, so nothing is lost.",
          profiles && `It also swaps the old StackOps line in ${profiles} for the current one, and keeps a copy of the file beside it.`,
        ]
      : [
          `StackOps copies ${plural(total("offered"), "file")} into ${place}, over the ones of the same name, and marks every file in that folder as runnable.`,
          total("changed") > 0 && `${plural(total("changed"), "file")} changed on this machine ${total("changed") === 1 ? "goes" : "go"} back to the packaged version.`,
          "Your own scripts in that folder stay.",
        ];
    const sure = await confirmAction({ title: `Copy the packaged ${words.title.toLowerCase()}?`, body: body.filter(Boolean).join(" "), confirm: lost > 0 && set.replaces ? "Replace the folder" : "Copy", tone: lost > 0 ? "danger" : "primary" });
    // The run's end tells every page its data is stale, which reads this comparison again.
    if (sure) void activity.start({ title: `Copy the packaged ${words.title.toLowerCase()}`, emoji: "📋", arguments: [...TOOL_PATH.split(" "), words.which], interactive: false, reveal: true }).catch((error) => toast(error.message));
  }

  const supported = value?.supported;
  return (
    <div className={`settings-assets space-part swap${loading ? " loading" : ""}`}>
      <Header context={context} place={PLACE} title="Packaged files" refresh={assets.reload}
        lede="The scripts and ready-made settings StackOps ships, compared with the copies on this machine." />
      {!value && Boolean(failure) && <Retry title="The packaged files could not be compared" error={failure} retry={assets.reload} />}
      {!value && !failure && <div className="settings-assets-sets"><div className="skeleton card" /><div className="skeleton card" /></div>}
      {value && !supported && <div className="notice"><h3>Nothing is packaged for this system</h3><p>StackOps ships these files for macOS, Linux and Windows.</p></div>}
      {value && supported && <>
        <div className="settings-assets-sets">
          {value.sets.map((set, i) => {
            const words = ASSET_SETS[set.id];
            const total = (key: CountKey) => totalOf(set.groups, key);
            const counts = { same: total("same"), changed: total("changed"), extra: total("extra"), missing: total("missing"), offered: total("offered") };
            const matches = !differsBy(counts);
            const line = !set.on_machine ? "Not on this machine yet." : matches
              ? `All ${plural(counts.offered, "file")} here match what StackOps ships.`
              : `${plural(counts.offered, "packaged file")} · ${countsLine(counts)}`;
            return (
              <article key={set.id} className={`settings-assets-set rise ${matches ? "same" : "differs"}`} style={{ "--i": i } as CSSProperties}>
                <header>
                  <Emoji emoji={words.emoji} name={`${TOOL_PATH} ${set.id}`} size={46} />
                  <div><h3>{words.title}</h3><p>{words.about}</p></div>
                </header>
                <StandingBar counts={counts} />
                <p className="settings-assets-line">{line}</p>
                <footer>
                  <Path path={set.target} /><span className="spacer" />
                  <Button glyph="download" small primary={!matches} title="Says what it will change and asks first" onClick={() => copy(set, value)}>
                    {matches ? "Copy again" : `Copy ${words.title.toLowerCase()}`}
                  </Button>
                </footer>
              </article>
            );
          })}
        </div>
        <Folders groups={value.sets.find((set) => set.id === "settings")?.groups ?? []} />
      </>}
    </div>
  );
}
