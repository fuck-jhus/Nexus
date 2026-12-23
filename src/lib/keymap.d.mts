export const LAYOUTS: Record<string, string>;
export const KEY: Record<string, number>;
export interface Stroke { keysym: number; code?: string; mods: string[]; char: string }
export function keysym(char: string): number;
export function toStrokes(text: string, layout?: string): { strokes: Stroke[]; unsupported: string[] };
export function cleanPaste(text: string): string;
