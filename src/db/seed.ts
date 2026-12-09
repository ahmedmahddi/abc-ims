/**
 * Load seed/clients/<slug>/{client.json, templates/*.json, documents/*.json}.
 * Each client gets its own copies of templates: nothing is shared between clients.
 */
import fs from "node:fs";
import path from "node:path";
import type { DB } from "./client";
import { createClient, createDocument, createFolder, createTemplate, getClientBySlug } from "./repo";

type ClientFile = { slug: string; name: string; folders: string[] };
type TemplateFile = { code: string; title: string; version: string; documentDate?: string; folder?: string; definition: unknown };
type DocumentFile = { template: string; title: string; documentDate?: string; data: Record<string, unknown> };

const readJson = <T,>(p: string): T => JSON.parse(fs.readFileSync(p, "utf8")) as T;
const jsonFiles = (dir: string) =>
  fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => path.join(dir, f)) : [];

export function seedFrom(db: DB, seedDir: string) {
  const summary: Record<string, { templates: number; documents: number }> = {};
  for (const slug of fs.readdirSync(seedDir).sort()) {
    const dir = path.join(seedDir, slug);
    const cf = path.join(dir, "client.json");
    if (!fs.existsSync(cf)) continue;
    const c = readJson<ClientFile>(cf);
    if (getClientBySlug(db, c.slug)) continue; // idempotent: never overwrite a client's live data
    const client = createClient(db, { slug: c.slug, name: c.name });

    // Folder paths "A/B/C" → nested folders.
    const byPath = new Map<string, string>();
    const ensureFolder = (p: string): string => {
      const existing = byPath.get(p);
      if (existing) return existing;
      const parts = p.split("/");
      const parentId = parts.length > 1 ? ensureFolder(parts.slice(0, -1).join("/")) : null;
      const f = createFolder(db, { clientId: client.id, name: parts[parts.length - 1], parentId, position: byPath.size });
      byPath.set(p, f.id);
      return f.id;
    };
    c.folders.forEach(ensureFolder);

    const byCode = new Map<string, string>();
    for (const tf of jsonFiles(path.join(dir, "templates"))) {
      const t = readJson<TemplateFile>(tf);
      const row = createTemplate(db, {
        clientId: client.id,
        folderId: t.folder ? ensureFolder(t.folder) : null,
        code: t.code,
        title: t.title,
        version: t.version,
        documentDate: t.documentDate ?? null,
        definition: t.definition,
      });
      byCode.set(t.code, row.id);
    }
    let docs = 0;
    for (const df of jsonFiles(path.join(dir, "documents"))) {
      const d = readJson<DocumentFile>(df);
      const templateId = byCode.get(d.template);
      if (!templateId) throw new Error(`${df}: unknown template ${d.template}`);
      createDocument(db, { templateId, title: d.title, documentDate: d.documentDate ?? null, data: d.data, savedBy: "import" });
      docs++;
    }
    summary[c.slug] = { templates: byCode.size, documents: docs };
  }
  return summary;
}
