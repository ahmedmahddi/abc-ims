import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "@/db/client";
import { seedFrom } from "@/db/seed";
import { getClientBySlug } from "@/db/repo";
import {
  authenticate, canAccessClient, canEditTemplates, countUsers, createSession, createUser, deleteSession,
  hashPassword, setPassword, userForSession, verifyPassword, SESSION_DAYS,
} from "@/db/auth";
import { sessions } from "@/db/tables";

let db: DB;
beforeEach(() => {
  db = openDb(":memory:");
  seedFrom(db, path.join(process.cwd(), "seed/clients"));
});
const PW = "correct horse battery";

describe("passwords", () => {
  it("hashes with a random salt and verifies", () => {
    const a = hashPassword(PW);
    expect(a).not.toBe(hashPassword(PW));
    expect(verifyPassword(PW, a)).toBe(true);
    expect(verifyPassword("wrong password!", a)).toBe(false);
  });
});

describe("accounts", () => {
  it("authenticates case-insensitively by email, never with a wrong password", () => {
    createUser(db, { email: "Consultant@Firm.test", name: "Consultant", password: PW, role: "consultant" });
    expect(authenticate(db, "consultant@firm.test", PW)?.role).toBe("consultant");
    expect(authenticate(db, "consultant@firm.test", "nope nope nope")).toBeNull();
    expect(authenticate(db, "nobody@firm.test", PW)).toBeNull();
    expect(countUsers(db)).toBe(1);
  });

  it("enforces password length and client attachment rules", () => {
    expect(() => createUser(db, { email: "a@b.test", name: "A", password: "short", role: "consultant" })).toThrow();
    expect(() => createUser(db, { email: "a@b.test", name: "A", password: PW, role: "client" })).toThrow();
    const eba = getClientBySlug(db, "eba")!;
    expect(() => createUser(db, { email: "a@b.test", name: "A", password: PW, role: "consultant", clientId: eba.id })).toThrow();
  });

  it("refuses duplicate emails", () => {
    createUser(db, { email: "a@b.test", name: "A", password: PW, role: "consultant" });
    expect(() => createUser(db, { email: "A@B.test", name: "A2", password: PW, role: "consultant" })).toThrow();
  });
});

describe("sessions", () => {
  it("stores only a hash of the token and expires", () => {
    const u = createUser(db, { email: "a@b.test", name: "A", password: PW, role: "consultant" });
    const now = new Date("2026-12-09T10:00:00Z");
    const { token } = createSession(db, u.id, now);
    expect(db.select().from(sessions).all().map((s) => s.id)).not.toContain(token);
    expect(userForSession(db, token, now)?.id).toBe(u.id);
    expect(userForSession(db, token, new Date(now.getTime() + (SESSION_DAYS + 1) * 86400_000))).toBeNull();
    expect(userForSession(db, "forged-token", now)).toBeNull();
    deleteSession(db, token);
    expect(userForSession(db, token, now)).toBeNull();
  });

  it("changing the password ends existing sessions", () => {
    const u = createUser(db, { email: "a@b.test", name: "A", password: PW, role: "consultant" });
    const { token } = createSession(db, u.id);
    setPassword(db, "a@b.test", "another long password");
    expect(userForSession(db, token)).toBeNull();
    expect(authenticate(db, "a@b.test", "another long password")).not.toBeNull();
  });
});

describe("access rules", () => {
  it("client staff see only their own client; consultants see all and edit templates", () => {
    const eba = getClientBySlug(db, "eba")!;
    const mts = getClientBySlug(db, "mts")!;
    const staff = createUser(db, { email: "s@eba.test", name: "S", password: PW, role: "client", clientId: eba.id });
    const cons = createUser(db, { email: "c@firm.test", name: "C", password: PW, role: "consultant" });
    expect(canAccessClient(staff, eba.id)).toBe(true);
    expect(canAccessClient(staff, mts.id)).toBe(false);
    expect(canAccessClient(cons, mts.id)).toBe(true);
    expect(canEditTemplates(staff)).toBe(false);
    expect(canEditTemplates(cons)).toBe(true);
  });
});
