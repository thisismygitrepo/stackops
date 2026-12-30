// Reads one of the drawings in app/explainers and hands back its <svg>, ready to go into the page. The file is parsed as a picture, so nothing
// in it is ever read as page markup.
export async function readDrawing(address: string) {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`The drawing did not load: ${address} answered ${response.status}.`);
  const parsed = new DOMParser().parseFromString(await response.text(), "image/svg+xml");
  if (parsed.querySelector("parsererror") || !(parsed.documentElement instanceof SVGSVGElement)) throw new Error(`The drawing at ${address} is not a picture a browser can read.`);
  return document.importNode(parsed.documentElement, true);
}
