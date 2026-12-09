/**
 * Reference files: upload, list, read, delete. Files are never served from a
 * public folder; every download goes through an access check.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { and, desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { DB } from "./client";
import { referenceFiles } from "./tables";

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Allowed types, keyed by extension. `magic` = leading bytes the content must start with. */
const TYPES: Record<string, { mime: string; inline: boolean; magic?: number[][] }> = {
  pdf: { mime: "application/pdf", inline: true, magic: [[0x25, 0x50, 0x44, 0x46]] },
  png: { mime: "image/png", inline: true, magic: [[0x89, 0x50, 0x4e, 0x47]] },
  jpg: { mime: "image/jpeg", inline: true, magic: [[0xff, 0xd8, 0xff]] },
  jpeg: { mime: "image/jpeg", inline: true, magic: [[0xff, 0xd8, 0xff]] },
  gif: { mime: "image/gif", inline: true, magic: [[0x47, 0x49, 0x46, 0x38]] },
  webp: { mime: "image/webp", inline: true, magic: [[0x52, 0x49, 0x46, 0x46]] },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", inline: false, magic: [[0x50, 0x4b]] },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", inline: false, magic: [[0x50, 0x4b]] },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", inline: false, magic: [[0x50, 0x4b]] },
  doc: { mime: "application/msword", inline: false, magic: [[0xd0, 0xcf, 0x11, 0xe0]] },
  xls: { mime: "application/vnd.ms-excel", inline: false, magic: [[0xd0, 0xcf, 0x11, 0xe0]] },
  zip: { mime: "application/zip", inline: false, magic: [[0x50, 0x4b]] },
};
export const ALLOWED_EXTENSIONS = Object.keys(TYPES);

export class FileRejected extends Error {}

export function filesDir() {
  return process.env.FILES_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data/files");
}

/** Where one stored file lives. Runtime data, so the bundler must not trace it. */
function storedPath(clientId: string, id?: string) {
  return id ? path.join(/*turbopackIgnore: true*/ filesDir(), clientId, id) : path.join(/*turbopackIgnore: true*/ filesDir(), clientId);
}

function extOf(name: string) {
  return path.extname(name).slice(1).toLowerCase();
}

/** Check type by extension AND content, so a renamed executable is refused. */
export function checkFile(name: string, bytes: Buffer) {
  const ext = extOf(name);
  const t = TYPES[ext];
  if (!t) throw new FileRejected(`Type de fichier non accepté (.${ext || "?"}). Acceptés : ${ALLOWED_EXTENSIONS.join(", ")}.`);
  if (bytes.length === 0) throw new FileRejected("Le fichier est vide.");
  if (bytes.length > MAX_FILE_BYTES) throw new FileRejected("Le fichier dépasse 25 Mo.");
  if (t.magic && !t.magic.some((m) => m.every((b, i) => bytes[i] === b))) {
    throw new FileRejected(`Le contenu ne correspond pas à un fichier .${ext}.`);
  }
  return t;
}

/** Keep a readable, safe file name for downloads. */
export function safeName(name: string) {
  const base = path.basename(name.replace(/\\/g, "/"));
  return base.replace(/[\u0000-\u001f"<>:|?*]/g, "_").slice(0, 180) || "fichier";
}

export function addReferenceFile(
  db: DB,
  input: { clientId: string; folderId?: string | null; title?: string; originalName: string; bytes: Buffer; uploadedBy: string },
) {
  const t = checkFile(input.originalName, input.bytes);
  const id = nanoid(14);
  fs.mkdirSync(storedPath(input.clientId), { recursive: true });
  const target = storedPath(input.clientId, id);
  fs.writeFileSync(target, input.bytes, { flag: "wx" });
  const name = safeName(input.originalName);
  const row = {
    id,
    clientId: input.clientId,
    folderId: input.folderId ?? null,
    title: (input.title ?? "").trim() || name.replace(/\.[^.]+$/, ""),
    originalName: name,
    mime: t.mime,
    size: input.bytes.length,
    sha256: crypto.createHash("sha256").update(input.bytes).digest("hex"),
    uploadedBy: input.uploadedBy,
    uploadedAt: new Date().toISOString(),
  };
  try {
    db.insert(referenceFiles).values(row).run();
  } catch (e) {
    fs.rmSync(target, { force: true });
    throw e;
  }
  return row;
}

export function listReferenceFiles(db: DB, clientId: string) {
  return db.select().from(referenceFiles).where(eq(referenceFiles.clientId, clientId)).orderBy(desc(referenceFiles.uploadedAt)).all();
}

export function getReferenceFile(db: DB, id: string) {
  return db.select().from(referenceFiles).where(eq(referenceFiles.id, id)).get();
}

export function readReferenceFile(row: { clientId: string; id: string }) {
  return fs.readFileSync(storedPath(row.clientId, row.id));
}

export function isInline(mime: string) {
  return Object.values(TYPES).some((t) => t.mime === mime && t.inline);
}

export function deleteReferenceFile(db: DB, id: string, clientId: string) {
  const row = db.select().from(referenceFiles).where(and(eq(referenceFiles.id, id), eq(referenceFiles.clientId, clientId))).get();
  if (!row) return false;
  db.delete(referenceFiles).where(eq(referenceFiles.id, id)).run();
  fs.rmSync(storedPath(row.clientId, row.id), { force: true });
  return true;
}
