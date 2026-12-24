// Types of search-text.js for the build and the tests. The browser does not load this file.
export const TEXT_STOP: Set<string>;
export type Term = { w: string; s: string };
export function stem(word: string): string;
export function wordsOf(text: string): string[];
export function termsOf(query: string): Term[];
export function wordUrl(word: string): string;
export function passageUrl(n: number, per: number): string;
/** `n` passages; `per` in one file; `len` the words of each; `page` the number of the page that each belongs to. */
export type TextIndex = { v: number; n: number; per: number; avg: number; len: number[]; page: number[]; pages: number };
/** A word of the index to its passages: number, times, number, times. */
export type WordFile = { v: number; w: Record<string, number[]> };
/** Address with the anchor, title of the page, kind of the page, heading of the passage, text. */
export type Passage = [string, string, string, string, string];
export type PassageFile = { v: number; p: Passage[] };
export function textLookup(q: string, index: TextIndex, load: (url: string) => Promise<WordFile | null> | WordFile | null): Promise<{ terms: Term[]; hits: number[]; all: boolean }>;
export function snippet(text: string, terms: Term[]): [string, boolean][];
