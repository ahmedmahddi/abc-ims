CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS clients_slug ON clients(slug);
CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES clients(id), parent_id TEXT,
  name TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS folders_client ON folders(client_id);
CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES clients(id), folder_id TEXT REFERENCES folders(id),
  family_id TEXT NOT NULL, code TEXT NOT NULL, title TEXT NOT NULL, version TEXT NOT NULL,
  document_date TEXT, kind TEXT NOT NULL, status TEXT NOT NULL, definition TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS templates_client ON templates(client_id);
CREATE INDEX IF NOT EXISTS templates_family ON templates(family_id);
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES clients(id), folder_id TEXT REFERENCES folders(id),
  template_id TEXT NOT NULL REFERENCES templates(id), title TEXT NOT NULL, document_date TEXT,
  data TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS documents_client ON documents(client_id);
CREATE INDEX IF NOT EXISTS documents_template ON documents(template_id);
CREATE TABLE IF NOT EXISTS document_revisions (
  id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id), revision INTEGER NOT NULL,
  data TEXT NOT NULL, saved_at TEXT NOT NULL, saved_by TEXT NOT NULL, note TEXT);
CREATE INDEX IF NOT EXISTS revisions_document ON document_revisions(document_id);
