import type { Activity } from "./activity";
import type { SPACES } from "./catalog";

export type SpaceId = typeof SPACES[number]["id"];
export type Preset = Record<string, string>;
export type ToolOptions = { preset?: Preset; title?: string; plain?: boolean };
export type Guides = Record<string, (given: { preset: Preset }) => void | Promise<void>>;

export interface AppContext {
  activity: Activity;
  tools: { open(path: string, options?: ToolOptions): Promise<void> };
  openSearch(initial?: string): void;
}

export interface Part {
  element: HTMLElement;
  show(route: string[]): void;
}

export interface FeatureModule {
  open(context: AppContext, given: { preset: Preset }): unknown;
  createPart?: (context: AppContext) => Part;
}

export interface Feature {
  path: string;
  space?: SpaceId;
  part?: string;
  load: () => Promise<FeatureModule>;
}
