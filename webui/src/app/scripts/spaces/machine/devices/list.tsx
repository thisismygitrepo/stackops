import { type DeviceView, type DeviceHandlers, groupsOf, matcher, ranked, rowsOf } from "./model";
import type * as Wire from "../../../../../api/contracts";
import { useLayoutEffect, useRef } from "react";
import { rise } from "../../../motion";
import { button, notice } from "../../../widgets";
import { DiskCard, rankedCard, sharesCard } from "./disk_card";

export function DeviceList({
  picture,
  platform,
  view,
  handlers,
}: {
  picture: Wire.StoragePicture;
  platform: string;
  view: DeviceView;
  handlers: DeviceHandlers;
}) {
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    rise(list.current!);
  }, []);
  const groups = groupsOf(picture);
  const every = rowsOf(groups);
  const shown = every.filter(matcher(view));
  const options = { view, platform, handlers, ranked: false };
  const narrowed = view.state !== "all" || view.term.trim() !== "";
  let content;
  if (every.length === 0 && groups.length === 0) {
    content = [
      notice({
        glyph: "database",
        title: "No disks were found",
        body: "This system shows no storage to StackOps. Inside a container or a locked-down account that is expected.",
      }),
    ];
  } else if (view.order === "disk") {
    content = groups
      .filter(group => view.place === "all" || group.place === view.place)
      .map(group => [group, shown.filter(row => row.group === group)] as const)
      .filter(([, rows]) => rows.length > 0 || !narrowed)
      .map(([group, rows]) =>
        group.disk ? <DiskCard key={group.id} group={group} rows={rows} options={options} /> : sharesCard(group, rows, options),
      );
  } else {
    content = shown.length ? [rankedCard(ranked(shown, view.order), options, view.order)] : [];
  }
  if (content.length === 0) {
    content = [
      notice({
        glyph: "search",
        title: "Nothing matches",
        body: "No disk or volume fits what is chosen above.",
        action: button({ label: "Show everything", small: true, onclick: handlers.clearFilters }),
      }),
    ];
  }
  return (
    <div ref={list} className="devices-list">
      {content.length === 1 ? content[0] : content}
    </div>
  );
}
