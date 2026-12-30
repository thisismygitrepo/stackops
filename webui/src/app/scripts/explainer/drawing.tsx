import { memo, type Ref } from "react";
// Reads one of the drawings in app/explainers and hands back its <svg>, ready to go into the page. The file is parsed as a picture, so nothing
// in it is ever read as page markup.
export async function readDrawing(address: string) {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`The drawing did not load: ${address} answered ${response.status}.`);
  const parsed = new DOMParser().parseFromString(await response.text(), "image/svg+xml");
  if (parsed.querySelector("parsererror") || !(parsed.documentElement instanceof SVGSVGElement))
    throw new Error(`The drawing at ${address} is not a picture a browser can read.`);
  const svg = parsed.documentElement;
  return {
    className: svg.getAttribute("class") ?? undefined,
    label: svg.getAttribute("aria-label") ?? undefined,
    viewBox: svg.getAttribute("viewBox") ?? undefined,
    markup: { __html: svg.innerHTML },
  };
}

export type Diagram = Awaited<ReturnType<typeof readDrawing>>;
export const Drawing = memo(function Drawing({ asset, ref }: { asset: Diagram; ref: Ref<SVGSVGElement> }) {
  return (
    <svg ref={ref} className={asset.className} role="group" aria-label={asset.label} viewBox={asset.viewBox} dangerouslySetInnerHTML={asset.markup} />
  );
});
