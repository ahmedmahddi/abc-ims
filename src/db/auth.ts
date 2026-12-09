/**
 * Local accounts and sessions. No external identity provider is needed:
 * passwords are hashed with scrypt, sessions are random tokens whose SHA-256
 * is stored server-side, so a leaked database does not leak live sessions.
 */
import crypto from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { DB } from "./client";
import { sessions, users } from "./tables";

export type Role = "consultant" | "client";
export type User = typeof users.$inferSelect;
export type PublicUser = Pick<User, "id" | "email" | "name" | "role" | "clientId">;

export const SESSION_DAYS = 14;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 } as const;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, n, r, p, saltB64, keyB64] = stored.split("$");
  if (scheme !== "scrypt") return false;
  const expected = Buffer.from(keyB64, "base64");
  const key = crypto.scryptSync(password, Buffer.from(saltB64, "base64"), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
  return crypto.timingSafeEqual(key, expected);
}

export const MIN_PASSWORD = 10;

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function createUser(
  db: DB,
  input: { email: string; name: string; password: string; role: Role; clientId?: string | null },
): PublicUser {
  if (input.password.length < MIN_PASSWORD) throw new Error(`Le mot de passe doit faire au moins ${MIN_PASSWORD} caractères.`);
  if (input.role === "client" && !input.clientId) throw new Error("Un utilisateur client doit être rattaché à un client.");
  if (input.role === "consultant" && input.clientId) throw new Error("Un consultant n'est rattaché à aucun client.");
  const row = {
    id: nanoid(12),
    email: normalizeEmail(input.email),
    name: input.name.trim(),
    passwordHash: hashPassword(input.password),
    role: input.role,
    clientId: input.clientId ?? null,
    createdAt: new Date().toISOString(),
    disabled: false,
  };
  db.insert(users).values(row).run();
  return toPublic(row);
}

export function setPassword(db: DB, email: string, password: string) {
  if (password.length < MIN_PASSWORD) throw new Error(`Le mot de passe doit faire au moins ${MIN_PASSWORD} caractères.`);
  const r = db.update(users).set({ passwordHash: hashPassword(password) }).where(eq(users.email, normalizeEmail(email))).run();
  if (r.changes === 0) throw new Error("Utilisateur introuvable");
  // Changing the password signs the person out everywhere.
  const u = db.select().from(users).where(eq(users.email, normalizeEmail(email))).get()!;
  db.delete(sessions).where(eq(sessions.userId, u.id)).run();
}

export function countUsers(db: DB) {
  return db.select({ id: users.id }).from(users).all().length;
}

function toPublic(u: Pick<User, "id" | "email" | "name" | "role" | "clientId">): PublicUser {
  return { id: u.id, email: u.email, name: u.name, role: u.role, clientId: u.clientId };
}

// A fixed dummy hash so a wrong email costs the same time as a wrong password.
const DUMMY_HASH = hashPassword(crypto.randomBytes(12).toString("hex"));

/** Check credentials; returns the user or null (same answer for unknown email and wrong password). */
export function authenticate(db: DB, email: string, password: string): PublicUser | null {
  const u = db.select().from(users).where(eq(users.email, normalizeEmail(email))).get();
  const ok = verifyPassword(password, u?.passwordHash ?? DUMMY_HASH);
  if (!u || !ok || u.disabled) return null;
  return toPublic(u);
}

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/** Start a session; returns the cookie token (only its hash is stored). */
export function createSession(db: DB, userId: string, now = new Date()): { token: string; expiresAt: Date } {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86400_000);
  db.delete(sessions).where(lt(sessions.expiresAt, now.toISOString())).run();
  db.insert(sessions).values({ id: sha256(token), userId, createdAt: now.toISOString(), expiresAt: expiresAt.toISOString() }).run();
  return { token, expiresAt };
}

export function userForSession(db: DB, token: string | undefined, now = new Date()): PublicUser | null {
  if (!token) return null;
  const row = db
    .select({ u: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, now.toISOString())))
    .get();
  if (!row || row.u.disabled) return null;
  return toPublic(row.u);
}

export function deleteSession(db: DB, token: string | undefined) {
  if (token) db.delete(sessions).where(eq(sessions.id, sha256(token))).run();
}

// ---------------------------------------------------------------- access rules

/** Consultants see every client; client staff only their own client. */
export function canAccessClient(user: PublicUser, clientId: string) {
  return user.role === "consultant" || user.clientId === clientId;
}

/** Only consultants author templates. */
export function canEditTemplates(user: PublicUser) {
  return user.role === "consultant";
}
