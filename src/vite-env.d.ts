/// <reference types="vite-plugin-pwa/client" />
import type {} from "beercss";

export interface AppChangelogCommitEntry {
  readonly hash: string;
  readonly date: string;
  readonly category: "add" | "change" | "fix" | "remove" | "other";
  readonly message: string;
  readonly summary: string;
}

export interface AppChangelogRelease {
  readonly version: string;
  readonly date: string;
  readonly commits: readonly AppChangelogCommitEntry[];
}

export interface AppReadmeTocItem {
  readonly level: 1 | 2 | 3 | 4;
  readonly id: string;
  readonly text: string;
}

declare global {
  const __APP_TITLE__: string;
  const __APP_VERSION__: string;
  const __APP_HOMEPAGE__: string;
  const __APP_DESCRIPTION__: string;
  const __APP_AUTHOR_NAME__: string;
  const __APP_AUTHOR_URL__: string;
  const __APP_REPOSITORY_URL__: string;
  const __APP_REPOSITORY_NAME__: string;
  const __APP_LICENSE__: string;
  const __APP_CHANGELOG__: readonly AppChangelogRelease[];
  const __APP_README_HTML__: string;
  const __APP_README_TOC__: readonly AppReadmeTocItem[];
}

export {};
