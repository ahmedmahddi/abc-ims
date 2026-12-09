/**
 * Data access for the v1 user path:
 * choose client → browse folders / search → open → edit → save → reopen,
 * New / Duplicate → print. Nothing else (no workflow, approvals, dashboards).
 */
import { and, asc, desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { DB } from "./client";
import { clients, documentRevisions, documents, folders, templates } from "./tables";
import { parseTemplateDefinition, type TemplateDefinition } from "@/core/schema";
import { duplicateData, emptyInstance, searchKey, withDefaults, type InstanceData } from "@/core/instance";

const now = () => new Date().toISOString();
const id = () => nanoid(12);

// ---------------------------------------------------------------- clients & folders

export function listClients(db: DB) {
  return db.select().from(clients).orderBy(asc(clients.name)).all();
}

export function getClientBySlug(db: DB, slug: string) {
  return db.select().from(clients).where(eq(clients.slug, slug)).get();
}

export function createClient(db: DB, input: { slug: string; name: string }) {
  const row = { id: id(), slug: input.slug, name: input.name, createdAt: now() };
  db.insert(clients).values(row).run();
  return row;
}

export function createFolder(db: DB, input: { clientId: string; name: string; parentId?: string | null; position?: number }) {
  const row = { id: id(), clientId: input.clientId, name: input.name, parentId: input.parentId ?? null, position: input.position ?? 0 };
  db.insert(folders).values(row).run();
  return row;
}

export function listFolders(db: DB, clientId: string) {
  return db.select().from(folders).where(eq(folders.clientId, clientId)).orderBy(asc(folders.position), asc(folders.name)).all();
}

// ---------------------------------------------------------------- templates

export type TemplateInput = {
  clientId: string;
  folderId?: string | null;
  code: string;
  title: string;
  version: string;
  documentDate?: string | null;
  definition: unknown;
};

export function createTemplate(db: DB, input: TemplateInput) {
  const def = parseTemplateDefinition(input.definition);
  const tid = id();
  const row = {
    id: tid,
    clientId: input.clientId,
    folderId: input.folderId ?? null,
    familyId: tid,
    code: input.code,
    title: input.title,
    version: input.version,
    documentDate: input.documentDate ?? null,
    kind: def.kind,
    status: "current" as const,
    definition: def,
    createdAt: now(),
  };
  db.insert(templates).values(row).run();
  return row;
}

export function getTemplate(db: DB, templateId: string) {
  const t = db.select().from(templates).where(eq(templates.id, templateId)).get();
  if (!t) return undefined;
  return { ...t, definition: parseTemplateDefinition(t.definition) };
}

/** Current templates of a client (superseded versions are history). */
export function listTemplates(db: DB, clientId: string) {
  return db
    .select()
    .from(templates)
    .where(and(eq(templates.clientId, clientId), eq(templates.status, "current")))
    .orderBy(asc(templates.code))
    .all();
}

export function templateHistory(db: DB, familyId: string) {
  return db.select().from(templates).where(eq(templates.familyId, familyId)).orderBy(desc(templates.createdAt)).all();
}

/**
 * New document version of a template (the source's own v00 → v01). The old
 * version becomes "superseded"; instances made from it are untouched.
 */
export function newTemplateVersion(
  db: DB,
  templateId: string,
  input: { version: string; documentDate?: string | null; definition: unknown; title?: string },
) {
  const prev = getTemplate(db, templateId);
  if (!prev) throw new Error("Template not found");
  if (prev.status !== "current") throw new ConflictError("Only the current version can be revised");
  const def = parseTemplateDefinition(input.definition);
  const row = {
    id: id(),
    clientId: prev.clientId,
    folderId: prev.folderId,
    familyId: prev.familyId,
    code: prev.code,
    title: input.title ?? prev.title,
    version: input.version,
    documentDate: input.documentDate ?? null,
    kind: def.kind,
    status: "current" as const,
    definition: def,
    createdAt: now(),
  };
  db.transaction((tx) => {
    // Two people publishing from the same version: only the first one wins.
    const r = tx
      .update(templates)
      .set({ status: "superseded" })
      .where(and(eq(templates.id, prev.id), eq(templates.status, "current")))
      .run();
    if (r.changes !== 1) throw new ConflictError("Only the current version can be revised");
    tx.insert(templates).values(row).run();
  });
  return row;
}

// ---------------------------------------------------------------- documents (instances)

export function createDocument(
  db: DB,
  input: { templateId: string; title?: string; documentDate?: string | null; data?: InstanceData; folderId?: string | null; savedBy?: string },
) {
  const t = getTemplate(db, input.templateId);
  if (!t) throw new Error("Template not found");
  const data = input.data ? withDefaults(t.definition, input.data) : emptyInstance(t.definition);
  const ts = now();
  const row = {
    id: id(),
    clientId: t.clientId,
    folderId: input.folderId ?? t.folderId,
    templateId: t.id,
    title: input.title ?? `${t.code} ${t.title}`,
    documentDate: input.documentDate ?? null,
    data,
    revision: 1,
    createdAt: ts,
    updatedAt: ts,
  };
  db.transaction((tx) => {
    tx.insert(documents).values(row).run();
    tx.insert(documentRevisions)
      .values({ id: id(), documentId: row.id, revision: 1, data, savedAt: ts, savedBy: input.savedBy ?? "local", note: "Création" })
      .run();
  });
  return row;
}

export function getDocument(db: DB, documentId: string) {
  const d = db.select().from(documents).where(eq(documents.id, documentId)).get();
  if (!d) return undefined;
  const t = getTemplate(db, d.templateId)!;
  return { ...d, data: withDefaults(t.definition, d.data as InstanceData), template: t };
}

export function listDocuments(db: DB, clientId: string) {
  return db.select().from(documents).where(eq(documents.clientId, clientId)).orderBy(desc(documents.updatedAt)).all();
}

export function listDocumentsForTemplateFamily(db: DB, familyId: string) {
  return db
    .select({ doc: documents, version: templates.version })
    .from(documents)
    .innerJoin(templates, eq(documents.templateId, templates.id))
    .where(eq(templates.familyId, familyId))
    .orderBy(desc(documents.updatedAt))
    .all();
}

export class ConflictError extends Error {}

/**
 * Save values. `expectedRevision` protects against two people overwriting
 * each other's work: the save is refused if someone saved in between.
 */
export function saveDocument(
  db: DB,
  documentId: string,
  input: { data: InstanceData; title?: string; documentDate?: string | null; expectedRevision: number; savedBy?: string; note?: string },
) {
  const cur = getDocument(db, documentId);
  if (!cur) throw new Error("Document not found");
  if (cur.revision !== input.expectedRevision) {
    throw new ConflictError(`Document was saved by someone else (revision ${cur.revision})`);
  }
  const ts = now();
  const revision = cur.revision + 1;
  const data = withDefaults(cur.template.definition, input.data);
  db.transaction((tx) => {
    tx.update(documents)
      .set({
        data,
        revision,
        updatedAt: ts,
        title: input.title ?? cur.title,
        documentDate: input.documentDate === undefined ? cur.documentDate : input.documentDate,
      })
      .where(eq(documents.id, documentId))
      .run();
    tx.insert(documentRevisions)
      .values({ id: id(), documentId, revision, data, savedAt: ts, savedBy: input.savedBy ?? "local", note: input.note ?? null })
      .run();
  });
  return { revision, updatedAt: ts };
}

/** Duplicate keeps the original's template version; registers may start with cleared rows. */
export function duplicateDocument(db: DB, documentId: string, opts: { clearRows?: boolean; title?: string; savedBy?: string } = {}) {
  const src = getDocument(db, documentId);
  if (!src) throw new Error("Document not found");
  return createDocument(db, {
    templateId: src.templateId,
    folderId: src.folderId,
    title: opts.title ?? `${src.title} (copie)`,
    documentDate: null,
    data: duplicateData(src.template.definition, src.data, { clearRows: opts.clearRows }),
    savedBy: opts.savedBy,
  });
}

export function listRevisions(db: DB, documentId: string) {
  return db
    .select({ revision: documentRevisions.revision, savedAt: documentRevisions.savedAt, savedBy: documentRevisions.savedBy, note: documentRevisions.note })
    .from(documentRevisions)
    .where(eq(documentRevisions.documentId, documentId))
    .orderBy(desc(documentRevisions.revision))
    .all();
}

// ---------------------------------------------------------------- library search

export type LibraryEntry = {
  kind: "template" | "document";
  id: string;
  code: string;
  title: string;
  version: string;
  documentDate: string | null;
  docKind: string;
  folderId: string | null;
};

/** Search by code and title, accent-insensitive; Arabic text searchable. */
export function searchLibrary(db: DB, clientId: string, query: string): LibraryEntry[] {
  const tpl = listTemplates(db, clientId);
  const byTemplate = new Map(
    db.select().from(templates).where(eq(templates.clientId, clientId)).all().map((t) => [t.id, t]),
  );
  const entries: LibraryEntry[] = [
    ...tpl.map((t) => ({
      kind: "template" as const,
      id: t.id,
      code: t.code,
      title: t.title,
      version: t.version,
      documentDate: t.documentDate,
      docKind: t.kind,
      folderId: t.folderId,
    })),
    ...listDocuments(db, clientId).map((d) => {
      const t = byTemplate.get(d.templateId)!;
      return {
        kind: "document" as const,
        id: d.id,
        code: t.code,
        title: d.title,
        version: t.version,
        documentDate: d.documentDate,
        docKind: t.kind,
        folderId: d.folderId,
      };
    }),
  ];
  const q = searchKey(query.trim());
  if (!q) return entries;
  return entries.filter((e) => searchKey(`${e.code} ${e.title}`).includes(q));
}

export type { TemplateDefinition };
