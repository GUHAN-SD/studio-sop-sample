// "Today" is always India time (the studios work in IST). Tests can move the clock with setNow().
const IST_MS = 330 * 60_000;
let override: Date | null = null;

export const setNow = (d: Date | null) => { override = d; };
export const now = () => override ?? new Date();
export const nowIso = () => now().toISOString();
/** yyyy-mm-dd in IST */
export const today = (d: Date = now()) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
/** HH:MM in IST */
export const timeNow = (d: Date = now()) => new Date(d.getTime() + IST_MS).toISOString().slice(11, 16);
