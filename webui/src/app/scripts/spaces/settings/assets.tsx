import { useState, type CSSProperties } from "react";
import type { AssetGroup, AssetSet, AssetsState } from "../../../../api/contracts";
import { tildify, toast } from "../../../../scripts/dom";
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
const FILTERS = [["all", "All folders"], ["changed", "Changed here"], ["missing", "Not copied"], ["extra", "Only here"]] as const;
const SORTS = [["name", "By name"], ["most", "Most different first"]] as const;

export function open() {
  location.hash = ASSETS_HASH;
}

function Folders({ groups }: { groups: AssetGroup[] }) {
  const [filter, setFilter] = useState<typeof FILTERS[number][0]>("all");
  const [sort, setSort] = useState<typeof SORTS[number][0]>("name");
  const [typed, setTyped] = useState("");
  const [opened] = useState(() => new Set<string>());
  const term = typed.trim().toLowerCase();
  const shown = groups.filter((group) => {
    if (filter !== "all" && !group[filter]) return false;
    return !term || [group.name || "top level", ...group.changed_names, ...group.missing_names, ...group.extra_names].join(" ").toLowerCase().includes(term);
  }).sort((left, right) => (sort === "most" ? differsBy(right) - differsBy(left) : 0) || left.name.localeCompare(right.name));
  const options = FILTERS.map(([id, label]) => [id, `${label} · ${id === "all" ? groups.length : groups.filter((group) => group[id] > 0).length}`] as const);
  const emptyFilter = filter !== "all" && !term;
  return (
    <section className="block">
      <div className="section-head">
        <h2>Settings, folder by folder</h2>
        <span className="count">{plural(groups.length, "folder")} · {groups.filter((group) => !differsBy(group)).length} match</span>
      </div>
      <div className="table-bar settings-assets-barrow">
        <Segments options={options} chosen={filter} onPick={setFilter} />
        <Search label="Search folders" text={typed} change={setTyped} />
        <span className="spacer" />
        <Segments options={SORTS} chosen={sort} onPick={setSort} />
      </div>
      <div className="settings-assets-list">
        {shown.map((group) => <FolderRow key={group.name} group={group} opened={opened} />)}
        {!shown.length && (
          <div className={`notice ${emptyFilter ? "good" : ""}`}>
            <h3>{emptyFilter ? "No folder is in this state" : "No folder matches"}</h3>
            <p>{emptyFilter ? "Nothing here fits this filter." : "Try a different word, or show every folder."}</p>
            <Button small onClick={() => { setFilter("all"); setTyped(""); }}>Show all folders</Button>
          </div>
        )}
      </div>
    </section>
  );
}

export default function PackagedFiles({ context }: PartProps) {
  const { activity, tools } = context;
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
      <Header context={context} place={PLACE} title="Packaged files"
        lede="The scripts and ready-made settings StackOps ships, held against the copies on this machine. See what a copy would change before you make one."
        refresh={{ title: "Compare the packaged files with this machine again", reload: assets.reload }}>
        <Button glyph="sliders" title="The command's own form, which can also copy both at once" onClick={() => tools.open(TOOL_PATH, { plain: true })}>All options</Button>
      </Header>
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
