// Server-side bridge: whenever a project's shoots or team change, push them to the WhatsApp reminder queue.
// (In the old frontend-only build the browser did this through /api/reminders/sync; now the server does it itself.)
import { syncShoots, type ShootInput } from "../modules/wa/service.js";
import type { CrewRole, Member, Project } from "../domain/types.js";
import type { Ctx } from "./ctx.js";

async function shootsOf(c: Ctx, p: Project, opts: { cancelAll?: boolean; onlyEvent?: string } = {}): Promise<ShootInput[]> {
  const members = new Map((await c.docs.list<Member>("members")).map((m) => [m.id, m]));
  const roles = new Map((await c.docs.list<CrewRole>("crewRoles")).map((r) => [r.id, r]));
  return p.events.filter((e) => !opts.onlyEvent || e.id === opts.onlyEvent).map((e) => ({
    id: e.id,
    projectId: p.id,
    client: p.clientName,
    shootType: e.name,
    date: e.date,
    startTime: e.callTime || undefined,
    place: e.venue || undefined,
    mapUrl: e.mapUrl || undefined,
    cancelled: !!e.cancelled || !!opts.cancelAll,
    team: e.slots.filter((s) => s.memberId && members.get(s.memberId)?.phone && members.get(s.memberId)?.status !== "inactive").map((s) => {
      const m = members.get(s.memberId!)!;
      return { memberId: m.id, name: m.name, phone: m.phone, role: roles.get(s.roleId)?.name };
    }),
  }));
}

/** notify = also send the "you are assigned" message to newly added people. */
export async function syncProject(c: Ctx, p: Project, notify: boolean) {
  const shoots = await shootsOf(c, p);
  if (shoots.length) await syncShoots(c.studio.id, shoots, { notify });
}
/** Project cancelled / deleted: cancel every waiting message. */
export async function cancelProjectShoots(c: Ctx, p: Project) {
  const shoots = await shootsOf(c, p, { cancelAll: true });
  if (shoots.length) await syncShoots(c.studio.id, shoots, { notify: false });
}
/** One shoot removed from a project (the event is already gone from p.events). */
export async function cancelOneShoot(c: Ctx, p: Project, ev: Project["events"][number]) {
  await syncShoots(c.studio.id, await shootsOf(c, { ...p, events: [ev] }, { cancelAll: true }), { notify: false });
}
