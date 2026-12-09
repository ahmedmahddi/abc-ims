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

/**
 * People who sign in. "consultant" = the firm's staff (all clients, can edit
 * templates). "client" = a client's staff (only their own client's space,
 * fill and save documents, no template editing).
 */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["consultant", "client"] }).notNull(),
  clientId: text("client_id").references(() => clients.id),
  createdAt: text("created_at").notNull(),
  disabled: integer("disabled", { mode: "boolean" }).notNull().default(false),
}, (t) => [uniqueIndex("users_email").on(t.email)]);

/** Server-side sessions. The id stored here is the SHA-256 of the cookie token. */
export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
}, (t) => [index("sessions_user").on(t.userId)]);

/**
 * External / reference material kept as files, not converted into fields:
 * legal texts, certification-body documents, standards, photos, brochures.
 * The bytes live on disk under FILES_DIR/<clientId>/<id>; this row is the catalogue.
 */
export const referenceFiles = sqliteTable("reference_files", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().references(() => clients.id),
  folderId: text("folder_id").references(() => folders.id),
  title: text("title").notNull(),
  originalName: text("original_name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  uploadedBy: text("uploaded_by").notNull(),
  uploadedAt: text("uploaded_at").notNull(),
}, (t) => [index("reference_files_client").on(t.clientId)]);
