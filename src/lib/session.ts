import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "@/db/client";
import { canAccessClient, canEditTemplates, userForSession, type PublicUser } from "@/db/auth";
import { getClientBySlug } from "@/db/repo";

export const SESSION_COOKIE = "ims_session";

export async function currentUser(): Promise<PublicUser | null> {
  const jar = await cookies();
  return userForSession(db(), jar.get(SESSION_COOKIE)?.value);
}

/** Pages: send signed-out visitors to the sign-in page. */
export async function requireUser(): Promise<PublicUser> {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}

/** A client's space, or 404 when the user may not see it (no hint that it exists). */
export async function requireClient(slug: string) {
  const user = await requireUser();
  const client = getClientBySlug(db(), slug);
  if (!client || !canAccessClient(user, client.id)) notFound();
  return { user, client };
}

export async function requireClientId(clientId: string) {
  const user = await requireUser();
  if (!canAccessClient(user, clientId)) notFound();
  return user;
}

export async function requireConsultant() {
  const user = await requireUser();
  if (!canEditTemplates(user)) notFound();
  return user;
}
