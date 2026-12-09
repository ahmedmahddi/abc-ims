"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db/client";
import { createUser, type Role } from "@/db/auth";
import { sessions, users } from "@/db/tables";
import { requireConsultant } from "@/lib/session";

export type UserFormState = { error?: string; ok?: string };

export async function addUserAction(_prev: UserFormState, formData: FormData): Promise<UserFormState> {
  await requireConsultant();
  const role = String(formData.get("role")) as Role;
  try {
    const u = createUser(db(), {
      email: String(formData.get("email") ?? ""),
      name: String(formData.get("name") ?? ""),
      password: String(formData.get("password") ?? ""),
      role: role === "consultant" ? "consultant" : "client",
      clientId: role === "consultant" ? null : String(formData.get("clientId") || "") || null,
    });
    revalidatePath("/admin/users");
    return { ok: `Compte créé pour ${u.email}.` };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur";
    return { error: msg.includes("UNIQUE") ? "Cette adresse e-mail a déjà un compte." : msg };
  }
}

export async function toggleUserAction(formData: FormData) {
  const me = await requireConsultant();
  const id = String(formData.get("userId"));
  if (id === me.id) return; // never lock yourself out
  const u = db().select().from(users).where(eq(users.id, id)).get();
  if (!u) return;
  db().update(users).set({ disabled: !u.disabled }).where(eq(users.id, id)).run();
  if (!u.disabled) db().delete(sessions).where(eq(sessions.userId, id)).run();
  revalidatePath("/admin/users");
}
