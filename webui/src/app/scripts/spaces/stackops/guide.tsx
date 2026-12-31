import { useState } from "react";
import type { PageProps } from "../../Panel";
import type { GuideLink } from "./guide/markdown_inline";
import "../../../styles/stackops_guide.css";
import { DocsCard } from "./guide/docs";
import { Readme } from "./guide/readme";
import { partHead, useAsk } from "./kit";
import { areaOf } from "./words";

export function Page({ context, rest }: PageProps) {
  const [links, noteLinks] = useState<GuideLink[]>([]);
  const ask = useAsk(context.activity, "guide");
  return (
    <div className="stackops-guide">
      {partHead({ title: areaOf("guide").title, lede: "Run the full documentation on this machine, or read the readme below.", actions: [ask] })}
      <DocsCard context={context} rest={rest} links={links} />
      <Readme onLinks={noteLinks} reveal={rest[0] === "readme"} />
    </div>
  );
}
