import { row, rows, run, table, type Coll } from "./connection.js";
import { nowIso } from "../lib/clock.js";

export type { Coll } from "./connection.js";

/** Document access for one studio: one table per collection, every query filtered by studio_id. Newest first, like the frontend store. */
export class Docs {
  constructor(public readonly studioId: string) {}

  async list<T>(coll: Coll): Promise<T[]> {
    const rs = await rows<{ data: T }>(`SELECT data FROM ${table(coll)} WHERE studio_id = ? ORDER BY seq DESC`, this.studioId);
    return rs.map((r) => r.data);
  }
  async get<T>(coll: Coll, id: string): Promise<T | undefined> {
    const r = await row<{ data: T }>(`SELECT data FROM ${table(coll)} WHERE studio_id = ? AND id = ?`, this.studioId, id);
    return r?.data;
  }
  async put<T extends { id: string }>(coll: Coll, item: T): Promise<T> {
    await run(`INSERT INTO ${table(coll)} (studio_id, id, data, updated_at) VALUES (?, ?, ?::jsonb, ?)
               ON CONFLICT (studio_id, id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
      this.studioId, item.id, JSON.stringify(item), nowIso());
    return item;
  }
  async patch<T extends { id: string }>(coll: Coll, id: string, p: Partial<T>): Promise<T | undefined> {
    const cur = await this.get<T>(coll, id);
    if (!cur) return undefined;
    const next = { ...cur, ...p } as T;
    // undefined in the patch means "clear this field"
    for (const k of Object.keys(p)) if ((p as Record<string, unknown>)[k] === undefined) delete (next as Record<string, unknown>)[k];
    return this.put(coll, next);
  }
  async remove(coll: Coll, id: string) {
    await run(`DELETE FROM ${table(coll)} WHERE studio_id = ? AND id = ?`, this.studioId, id);
  }
  async removeWhere<T>(coll: Coll, pred: (x: T) => boolean) {
    for (const x of await this.list<T & { id: string }>(coll)) if (pred(x)) await this.remove(coll, x.id);
  }
  async count(coll: Coll) {
    return (await row<{ n: number }>(`SELECT COUNT(*) n FROM ${table(coll)} WHERE studio_id = ?`, this.studioId))?.n ?? 0;
  }
}
