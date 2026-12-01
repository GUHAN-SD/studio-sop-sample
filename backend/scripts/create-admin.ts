import { initDb, closeDb } from "../src/db/connection.js";
import { createAdmin } from "../src/services/admin.js";

const email = process.argv[2] ?? process.env.ADMIN_EMAIL;
const password = process.argv[3] ?? process.env.ADMIN_PASSWORD;
if (!email || !password) {
  console.error("Usage: npm run admin:create -- <email> <password>\n  (or set ADMIN_EMAIL and ADMIN_PASSWORD)");
  process.exit(1);
}
await initDb();
try {
  const r = await createAdmin(email, password);
  console.log(`\nAdmin created: ${r.email}\n`);
  console.log("Add this to your authenticator app (Google Authenticator / Authy → Enter a setup key):");
  console.log(`  Secret : ${r.totpSecret}`);
  console.log(`  Link   : ${r.otpauth}\n`);
  console.log("Keep the secret safe — it is shown only now. Log in at POST /api/v1/admin/login, then /api/v1/admin/login/verify with the 6-digit code.");
} catch (e) {
  console.error("Could not create admin:", e instanceof Error ? e.message : e);
  process.exit(1);
}
await closeDb();
