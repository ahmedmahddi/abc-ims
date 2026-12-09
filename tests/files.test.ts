import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "@/db/client";
import { seedFrom } from "@/db/seed";
import { getClientBySlug, listFolders } from "@/db/repo";
import {
  addReferenceFile, checkFile, deleteReferenceFile, FileRejected, getReferenceFile, isInline,
  listReferenceFiles, MAX_FILE_BYTES, readReferenceFile, safeName,
} from "@/db/files";

const PDF = Buffer.from("%PDF-1.4\n%test\n");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let db: DB;
let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ims-files-"));
  process.env.FILES_DIR = dir;
  db = openDb(":memory:");
  seedFrom(db, path.join(process.cwd(), "seed/clients"));
});
afterEach(() => {
  delete process.env.FILES_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("file checks", () => {
  it("accepts allowed types whose content matches", () => {
    expect(checkFile("Rapport.PDF", PDF).mime).toBe("application/pdf");
    expect(checkFile("photo.png", PNG).mime).toBe("image/png");
  });
  it("refuses unknown extensions, renamed content, empty and oversized files", () => {
    expect(() => checkFile("run.exe", PDF)).toThrow(FileRejected);
    expect(() => checkFile("page.html", Buffer.from("<html>"))).toThrow(FileRejected);
    expect(() => checkFile("fake.pdf", Buffer.from("MZ\x90\x00"))).toThrow(/ne correspond pas/);
    expect(() => checkFile("empty.pdf", Buffer.alloc(0))).toThrow(/vide/);
    const big = Buffer.alloc(MAX_FILE_BYTES + 1);
    PDF.copy(big);
    expect(() => checkFile("big.pdf", big)).toThrow(/25 Mo/);
  });
  it("keeps only a safe base name", () => {
    expect(safeName("..\\..\\evil\\a.pdf")).toBe("a.pdf");
    expect(safeName("/etc/passwd")).toBe("passwd");
    expect(safeName('a"b<c>.pdf')).toBe("a_b_c_.pdf");
    expect(safeName("Procès-verbal réunion.pdf")).toBe("Procès-verbal réunion.pdf");
  });
  it("shows only PDFs and images inline", () => {
    expect(isInline("application/pdf")).toBe(true);
    expect(isInline("application/vnd.ms-excel")).toBe(false);
  });
});

describe("reference files", () => {
  it("stores, lists per client, reads back and deletes", () => {
    const eba = getClientBySlug(db, "eba")!;
    const mts = getClientBySlug(db, "mts")!;
    const folder = listFolders(db, eba.id)[0];
    const row = addReferenceFile(db, {
      clientId: eba.id, folderId: folder.id, originalName: "Certificat ISO.pdf", bytes: PDF, uploadedBy: "Consultant",
    });
    expect(row.title).toBe("Certificat ISO");
    expect(row.sha256).toHaveLength(64);
    expect(fs.existsSync(path.join(dir, eba.id, row.id))).toBe(true);
    expect(listReferenceFiles(db, eba.id).map((f) => f.id)).toEqual([row.id]);
    expect(listReferenceFiles(db, mts.id)).toEqual([]);
    expect(readReferenceFile(row).equals(PDF)).toBe(true);

    expect(deleteReferenceFile(db, row.id, mts.id)).toBe(false); // wrong client
    expect(getReferenceFile(db, row.id)).toBeDefined();
    expect(deleteReferenceFile(db, row.id, eba.id)).toBe(true);
    expect(getReferenceFile(db, row.id)).toBeUndefined();
    expect(fs.existsSync(path.join(dir, eba.id, row.id))).toBe(false);
  });
  it("writes nothing when the file is refused", () => {
    const eba = getClientBySlug(db, "eba")!;
    expect(() => addReferenceFile(db, { clientId: eba.id, originalName: "x.exe", bytes: PDF, uploadedBy: "C" })).toThrow();
    expect(fs.existsSync(path.join(dir, eba.id))).toBe(false);
    expect(listReferenceFiles(db, eba.id)).toEqual([]);
  });
});
