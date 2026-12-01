import { config } from "../config.js";

export interface Mail { to: string; subject: string; text: string }
const outbox: Mail[] = [];
export const sentMail = () => outbox;

export async function sendMail(m: Mail) {
  if (!config.isProd) { outbox.push(m); if (outbox.length > 50) outbox.shift(); }
  console.log(`[mail] to=${m.to} subject="${m.subject}"${config.isProd ? "" : `\n${m.text}`}`);
}
