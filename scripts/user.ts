/**
 * Manage accounts from the command line (works before anyone can sign in).
 *
 *   npm run user -- add --email you@firm.com --name "Your Name" --role consultant
 *   npm run user -- add --email staff@client.com --name "Name" --role client --client eba
 *   npm run user -- password --email you@firm.com
 *
 * The password is asked interactively (or read from IMS_PASSWORD), never passed as an argument.
 */
import readline from "node:readline";
import { parseArgs } from "node:util";
import { db } from "../src/db/client";
import { createUser, setPassword, type Role } from "../src/db/auth";
import { getClientBySlug } from "../src/db/repo";

async function askPassword(): Promise<string> {
  if (process.env.IMS_PASSWORD) return process.env.IMS_PASSWORD;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  // Hide what is typed.
  const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
  let muted = false;
  out._writeToOutput = (s: string) => { if (!muted) process.stdout.write(s); };
  return new Promise((resolve) => {
    rl.question("Mot de passe (10 caractères minimum) : ", (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { values } = parseArgs({
    args: rest,
    options: { email: { type: "string" }, name: { type: "string" }, role: { type: "string" }, client: { type: "string" } },
  });
  if (!values.email) throw new Error("--email est obligatoire");
  if (command === "add") {
    const role = (values.role ?? "consultant") as Role;
    let clientId: string | null = null;
    if (role === "client") {
      const c = values.client ? getClientBySlug(db(), values.client) : undefined;
      if (!c) throw new Error("--client <slug> est obligatoire pour un compte client (ex. eba, mts)");
      clientId = c.id;
    }
    const u = createUser(db(), { email: values.email, name: values.name ?? values.email, password: await askPassword(), role, clientId });
    console.log(`Compte créé : ${u.email} (${u.role})`);
  } else if (command === "password") {
    setPassword(db(), values.email, await askPassword());
    console.log("Mot de passe changé ; les sessions ouvertes sont fermées.");
  } else {
    throw new Error("Commande inconnue. Utilisez : add | password");
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
