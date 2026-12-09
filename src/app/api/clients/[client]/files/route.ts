import { NextResponse } from "next/server";
import { db } from "@/db/client";
import { canAccessClient } from "@/db/auth";
import { addReferenceFile, FileRejected, MAX_FILE_BYTES } from "@/db/files";
import { getClientBySlug, listFolders } from "@/db/repo";
import { currentUser } from "@/lib/session";
import { sameOrigin } from "@/lib/origin";

/** Upload a reference file (plain HTML form post; answers with a redirect back to the library). */
export async function POST(req: Request, ctx: { params: Promise<{ client: string }> }) {
  const { client: slug } = await ctx.params;
  if (!sameOrigin(req)) return NextResponse.json({ error: "bad origin" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const client = getClientBySlug(db(), slug);
  if (!client || !canAccessClient(user, client.id)) return NextResponse.json({ error: "not found" }, { status: 404 });

  const back = new URL(`/c/${slug}`, req.url);
  const fail = (msg: string) => {
    back.searchParams.set("fileError", msg);
    return NextResponse.redirect(back, 303);
  };
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_FILE_BYTES + 1024 * 1024) return fail("Le fichier dépasse 25 Mo.");

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Choisissez un fichier.");
  const folderId = String(form.get("folderId") ?? "") || null;
  if (folderId && !listFolders(db(), client.id).some((f) => f.id === folderId)) return fail("Dossier inconnu.");
  try {
    addReferenceFile(db(), {
      clientId: client.id,
      folderId,
      title: String(form.get("title") ?? ""),
      originalName: file.name,
      bytes: Buffer.from(await file.arrayBuffer()),
      uploadedBy: user.name,
    });
  } catch (e) {
    if (e instanceof FileRejected) return fail(e.message);
    throw e;
  }
  if (folderId) back.searchParams.set("folder", folderId);
  back.hash = "files";
  return NextResponse.redirect(back, 303);
}
