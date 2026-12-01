const IST_MS = 330 * 60_000;
let override: Date | null = null;

export const setNow = (d: Date | null) => { override = d; };
export const now = () => override ?? new Date();
export const nowIso = () => now().toISOString();
export const today = (d: Date = now()) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
export const timeNow = (d: Date = now()) => new Date(d.getTime() + IST_MS).toISOString().slice(11, 16);
