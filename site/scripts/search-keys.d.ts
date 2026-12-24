// Types of search-keys.js for the build and the tests. The browser does not load this file.
export const MIN: number;
export const STOP: Set<string>;
export type Cut = { kept: string[]; sq: string; k: string; /** A number without the letters before it; empty for other texts. */ tail: string; /** A number without the letters of its parts. */ stems: string[] };
export function norm(text: string): string;
export function cut(text: string): Cut;
export function keysOf(name: string): string[];
export function skeleton(word: string): string;
export function skeletonsOf(name: string): string[];
export function shardOf(key: string, split: { has(prefix: string): boolean }, start?: number): string;
export function fileOf(prefix: string): string;
export function score(name: Cut, query: Cut): number;
export function scoreLoose(name: Cut, query: Cut): number;
export type Hit = { url: string; label: string; hint: string; imp: number; name: string; points: number; own: number };
export type IndexFile = { v: number; more?: boolean; r: [string, string, string, number][]; n: (number | [number, string])[] };
export type Index = { v: number; records: number; names: number; split: string[]; common: string[]; sk: string[]; skCommon: string[] };
export const LOOSE_BELOW: number;
export function idxUrl(key: string, split: { has(prefix: string): boolean }): string;
export function skUrl(key: string, split: { has(prefix: string): boolean }): string;
export function lookup(q: string, index: Index, load: (url: string) => Promise<IndexFile | null> | IndexFile | null, opts?: { loose?: boolean }): Promise<{ hits: Hit[]; loose: Hit[]; more: boolean; short?: boolean }>;
export const ID_LISTS: string[];
export function idKeys(query: string): string[];
export function idUrl(key: string): string;
export function guideKey(query: string): string;
/** /search/guides.json: the key of a query, and the number of its guide; each guide is its heading and its pages (address, name, what it is). */
export type GuideFile = { v: number; k: Record<string, number>; g: [string, [string, string, string][]][] };
