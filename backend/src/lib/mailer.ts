// E-mail is not wired to a provider yet. Every mail the app wants to send (invite, password reset) goes through here.
// To go live, replace the body of sendMail with SendGrid / Resend / SES / SMTP — nothing else needs to change.
import { config } from "../config.js";

export interface Mail { to: string; subject: string; text: string }
const outbox: Mail[] = [];
export const sentMail = () => outbox;

export async function sendMail(m: Mail) {
  if (!config.isProd) { outbox.push(m); if (outbox.length > 50) outbox.shift(); }
  console.log(`[mail] to=${m.to} subject="${m.subject}"${config.isProd ? "" : `\n${m.text}`}`);
}
