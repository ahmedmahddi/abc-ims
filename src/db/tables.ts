import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";

export const clients = sqliteTable("clients", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  createdAt: text("created_at").notNull(),
}, (t) => [uniqueIndex("clients_slug").on(t.slug)]);

/** Folders mirror each client's own structure (processes, "Application 2025", ...). */
export const folders = sqliteTable("folders", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().references(() => clients.id),
  parentId: text("parent_id"),
  name: text("name").notNull(),
  position: integer("position").notNull().default(0),
}, (t) => [index("folders_client").on(t.clientId)]);

/**
 * One row per template *version*. All versions of a document family share a
 * familyId; exactly one of them has status "current". Existing instances keep
 * pointing at the version they were created from.
 */
export const templates = sqliteTable("templates", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().references(() => clients.id),
  folderId: text("folder_id").references(() => folders.id),
  familyId: text("family_id").notNull(),
  code: text("code").notNull(),
  title: text("title").notNull(),
  version: text("version").notNull(),
  /** Document date printed in the source cartouche, as written (dd/mm/yyyy). */
  documentDate: text("document_date"),
  kind: text("kind").notNull(),
  status: text("status", { enum: ["current", "superseded"] }).notNull(),
  definition: text("definition", { mode: "json" }).notNull(),
  createdAt: text("created_at").notNull(),
}, (t) => [index("templates_client").on(t.clientId), index("templates_family").on(t.familyId)]);

export const documents = sqliteTable("documents", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().references(() => clients.id),
  folderId: text("folder_id").references(() => folders.id),
  templateId: text("template_id").notNull().references(() => templates.id),
  title: text("title").notNull(),
  /** The document's own date (kept separate from created/updated timestamps). */
  documentDate: text("document_date"),
  data: text("data", { mode: "json" }).notNull(),
  revision: integer("revision").notNull().default(1),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (t) => [index("documents_client").on(t.clientId), index("documents_template").on(t.templateId)]);

/** Every save keeps a snapshot (who / when / what). */
export const documentRevisions = sqliteTable("document_revisions", {
  id: text("id").primaryKey(),
  documentId: text("document_id").notNull().references(() => documents.id),
  revision: integer("revision").notNull(),
  data: text("data", { mode: "json" }).notNull(),
  savedAt: text("saved_at").notNull(),
  savedBy: text("saved_by").notNull(),
  note: text("note"),
}, (t) => [index("revisions_document").on(t.documentId)]);
