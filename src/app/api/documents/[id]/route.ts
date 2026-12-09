import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db/client";
import { ConflictError, getDocument, saveDocument } from "@/db/repo";

const SaveBody = z.object({
  data: z.record(z.string(), z.unknown()),
  title: z.string(),
  documentDate: z.string().nullable(),
  expectedRevision: z.number().int().positive(),
});

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const doc = getDocument(db(), id);
  if (!doc) return NextResponse.json({ error: "not found" }, { status: 404 });
  const { template, ...rest } = doc;
  return NextResponse.json({ ...rest, template: { id: template.id, code: template.code, version: template.version } });
}

/** Save values. 409 when someone else saved in between (optimistic locking on revision). */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const parsed = SaveBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });
  const b = parsed.data;
  try {
    const r = saveDocument(db(), id, {
      data: b.data,
      title: b.title.trim() || "Sans titre",
      documentDate: b.documentDate,
      expectedRevision: b.expectedRevision,
    });
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof ConflictError) return NextResponse.json({ error: e.message }, { status: 409 });
    const msg = e instanceof Error ? e.message : "error";
    return NextResponse.json({ error: msg }, { status: msg === "Document not found" ? 404 : 500 });
  }
}
