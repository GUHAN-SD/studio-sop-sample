import { initDb, closeDb } from "../src/db/connection.js";
import { listPlans } from "../src/db/repo.js";

await initDb();
const plans = await listPlans();
console.log(`Database ready. Plans: ${plans.map((p) => p.name).join(", ")}`);
await closeDb();
