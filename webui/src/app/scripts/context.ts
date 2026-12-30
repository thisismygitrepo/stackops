import type { ComponentType } from "react";
import type { PageProps } from "./Panel";
import type { Activity } from "./activity";
import type { SPACES } from "./catalog";

export type SpaceId = (typeof SPACES)[number]["id"];
export type Preset = Record<string, string>;
export type ToolOptions = { preset?: Preset; title?: string; plain?: boolean };
export type Guides = Record<string, (given: { preset: Preset }) => void | Promise<void>>;

export interface AppContext {
  activity: Activity;
  tools: { open(path: string, options?: ToolOptions): Promise<void> };
  openSearch(initial?: string): void;
}

interface ToolModule {
  Page?: ComponentType<PageProps>;
  open(context: AppContext, given: { preset: Preset }): unknown;
}
export interface PageFeature {
  path: string;
  space: Exclude<SpaceId, "home" | "apps">;
  part: string;
  load: () => Promise<ToolModule & { Page: ComponentType<PageProps> }>;
}
type ToolFeature = { path: string; load: () => Promise<ToolModule> } & ({ space: "home" | "apps"; part: string } | { space?: never; part?: never });
export type Feature = ToolFeature | PageFeature;
