// The values of route.js that the build and its checks (TypeScript) read. The Worker itself is plain JavaScript.
export const CONTENT_SIGNAL: string;
export const API_CLASSES: readonly string[];
export const PACKS: number;
export const API_CATALOG: string;
export const OPENAPI: string;
export const API_PAGE: string;
export const MCP_PATH: string;
export function recordAsked(pathname: string): string | null;
export function packOf(id: string): string;
export function fromPack(text: string, id: string): string | null;
export function pageLinks(pathname: string): string;
