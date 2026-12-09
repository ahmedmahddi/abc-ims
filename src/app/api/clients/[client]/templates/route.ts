import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db/client";
import { canEditTemplates } from "@/db/auth";
import { ConflictError, createTemplate, getClientBySlug, getTemplate, listFolders, listTemplates, newTemplateVersion } from "@/db/repo";
import { checkTemplateText } from "@/core/check";
import { currentUser } from "@/lib/session";
import { sameOrigin } from "@/lib/origin";

const Meta = {
  title: z.string().trim().min(1, "titre obligatoire").max(300),
  version: z.string().trim().min(1, "version obligatoire").max(20),
  documentDate: z.string().trim().max(20).nullable(),
  definitionText: z.string().max(2_000_000),
};
const Body = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("version"), baseId: z.string(), ...Meta }),
  z.object({
    mode: z.literal("new"),
    code: z.string().trim().min(1, "code obligatoire").max(40),
    folderId: z.string().nullable(),
    ...Meta,
  }),
]);

/** Publish a template: a new version of an existing one, or a new template. Consultants only. */
export async function POST(req: Request, ctx: { params: Promise<{ client: string }> }) {
  const { client: slug } = await ctx.params;
  if (!sameOrigin(req)) return NextResponse.json({ error: "bad origin" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const client = getClientBySlug(db(), slug);
  if (!client || !canEditTemplates(user)) return NextResponse.json({ error: "not found" }, { status: 404 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" ; ") }, { status: 400 });
  }
  const b = parsed.data;
  const checked = checkTemplateText(b.definitionText);
  if (!checked.ok) return NextResponse.json({ error: "Le modèle contient des erreurs.", problems: checked.problems }, { status: 422 });
  const documentDate = b.documentDate || null;

  if (b.mode === "version") {
    const base = getTemplate(db(), b.baseId);
    if (!base || base.clientId !== client.id) return NextResponse.json({ error: "not found" }, { status: 404 });
    try {
      const row = newTemplateVersion(db(), base.id, { version: b.version, documentDate, title: b.title, definition: checked.definition });
      return NextResponse.json({ id: row.id });
    } catch (e) {
      if (e instanceof ConflictError) {
        return NextResponse.json({ error: "Une autre version a été publiée entre-temps. Copiez votre JSON, rouvrez le modèle, puis réessayez." }, { status: 409 });
      }
      throw e;
    }
  }

  if (b.folderId && !listFolders(db(), client.id).some((f) => f.id === b.folderId)) {
    return NextResponse.json({ error: "Dossier inconnu." }, { status: 400 });
  }
  if (listTemplates(db(), client.id).some((t) => t.code.toLowerCase() === b.code.toLowerCase())) {
    return NextResponse.json({ error: `Un modèle ${b.code} existe déjà pour ce client : ouvrez-le et publiez une nouvelle version.` }, { status: 409 });
  }
  const row = createTemplate(db(), {
    clientId: client.id, folderId: b.folderId, code: b.code, title: b.title, version: b.version, documentDate, definition: checked.definition,
  });
  return NextResponse.json({ id: row.id });
}
