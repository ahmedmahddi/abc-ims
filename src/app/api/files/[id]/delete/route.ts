import { NextResponse } from "next/server";
import { db } from "@/db/client";
import { deleteReferenceFile, getReferenceFile } from "@/db/files";
import { clients } from "@/db/tables";
import { eq } from "drizzle-orm";
import { currentUser } from "@/lib/session";
import { sameOrigin } from "@/lib/origin";

/** Delete a reference file. Consultants only. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!sameOrigin(req)) return NextResponse.json({ error: "bad origin" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const row = getReferenceFile(db(), id);
  if (!row || user.role !== "consultant") return NextResponse.json({ error: "not found" }, { status: 404 });
  deleteReferenceFile(db(), id, row.clientId);
  const client = db().select().from(clients).where(eq(clients.id, row.clientId)).get()!;
  return NextResponse.redirect(new URL(`/c/${client.slug}#files`, req.url), 303);
}
