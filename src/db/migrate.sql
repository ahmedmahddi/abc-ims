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
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL, password_hash TEXT NOT NULL,
  role TEXT NOT NULL, client_id TEXT REFERENCES clients(id), created_at TEXT NOT NULL, disabled INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS reference_files (
  id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES clients(id), folder_id TEXT REFERENCES folders(id),
  title TEXT NOT NULL, original_name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL,
  uploaded_by TEXT NOT NULL, uploaded_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS reference_files_client ON reference_files(client_id);
