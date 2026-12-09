import path from "node:path";
import { db } from "../src/db/client";
import { seedFrom } from "../src/db/seed";

const summary = seedFrom(db(), path.join(process.cwd(), "seed/clients"));
console.log("Seeded:", summary);
