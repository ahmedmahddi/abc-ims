import { NextResponse } from "next/server";
import { db } from "@/db/client";
import { canAccessClient } from "@/db/auth";
import { getReferenceFile, isInline, readReferenceFile } from "@/db/files";
import { currentUser } from "@/lib/session";

/** View (PDF / images, in the browser) or download a reference file, after an access check. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const user = await currentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  const row = getReferenceFile(db(), id);
  if (!row || !canAccessClient(user, row.clientId)) return new NextResponse("Introuvable", { status: 404 });
  const download = new URL(req.url).searchParams.has("download") || !isInline(row.mime);
  const encoded = encodeURIComponent(row.originalName);
  return new NextResponse(new Uint8Array(readReferenceFile(row)), {
    headers: {
      "content-type": row.mime,
      "content-length": String(row.size),
      "content-disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encoded}`,
      "x-content-type-options": "nosniff",
      // Images are never run as part of the app. PDFs skip this header: Chrome's PDF viewer refuses to open under a sandbox CSP.
      ...(row.mime.startsWith("image/") ? { "content-security-policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" } : {}),
      "cache-control": "private, no-store",
    },
  });
}
