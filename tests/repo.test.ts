import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "@/db/client";
import { seedFrom } from "@/db/seed";
import {
  ConflictError, createDocument, duplicateDocument, getClientBySlug, getDocument, getTemplate, listDocuments,
  listDocumentsForTemplateFamily, listFolders, listRevisions, listTemplates, newTemplateVersion, saveDocument, searchLibrary,
} from "@/db/repo";
import type { TableValue } from "@/core/instance";

let db: DB;
beforeEach(() => {
  db = openDb(":memory:");
  seedFrom(db, path.join(process.cwd(), "seed/clients"));
});

const eba = () => getClientBySlug(db, "eba")!;
const tpl = (slug: string, code: string) => listTemplates(db, getClientBySlug(db, slug)!.id).find((t) => t.code === code)!;

describe("client spaces", () => {
  it("seeds two separate clients with their own templates and folders", () => {
    expect(listTemplates(db, eba().id).map((t) => t.code).sort()).toEqual(["ID-GSM-002", "ID-QSE-002", "ID-QSE-007", "ID-QSE-008", "ID-QSE-012", "ID-QSE-017", "MMQ-QSE-002", "PCS-GSM"]);
    expect(listTemplates(db, getClientBySlug(db, "mts")!.id).map((t) => t.code).sort()).toEqual([
      "ID-ACH-007", "ID-MRH-008", "ID-MRH-019", "ID-MRH-020", "ID-QSE-002", "ID-QSE-008", "ID-QSE-009", "ID-QSE-016",
    ]);
    const names = listFolders(db, eba().id).map((f) => f.name);
    expect(names).toContain("Application 2025");
    expect(names).toContain("10-Traitement des NC");
  });

  it("is idempotent: seeding again does not duplicate or overwrite", () => {
    seedFrom(db, path.join(process.cwd(), "seed/clients"));
    expect(listTemplates(db, eba().id)).toHaveLength(8);
  });

  it("never lists one client's documents in another client's library", () => {
    const mts = getClientBySlug(db, "mts")!;
    expect(searchLibrary(db, mts.id, "MMQ")).toHaveLength(0);
    expect(searchLibrary(db, eba().id, "MMQ").length).toBeGreaterThan(0);
  });

  it("searches by code and accent-insensitive title, including Arabic", () => {
    expect(searchLibrary(db, eba().id, "non conformite").map((e) => e.code)).toContain("ID-QSE-008");
    expect(searchLibrary(db, eba().id, "مطلب").map((e) => e.code)).toEqual(["ID-GSM-002"]);
    expect(searchLibrary(db, eba().id, "gsm-002").map((e) => e.code)).toEqual(["ID-GSM-002"]);
  });
});

describe("save / reopen / duplicate", () => {
  it("New → save → reopen keeps values and records each save", () => {
    const t = tpl("eba", "ID-QSE-012");
    const d = createDocument(db, { templateId: t.id, title: "Registre NC 2026" });
    const data = getDocument(db, d.id)!.data;
    (data.reg_audit as TableValue).rows[0].cells.designation = "Constat d'audit";
    (data.reg_audit as TableValue).rows[0].cells.clotureCorrection = "Fin 2025";
    saveDocument(db, d.id, { data, expectedRevision: 1 });
    const reopened = getDocument(db, d.id)!;
    expect((reopened.data.reg_audit as TableValue).rows[0].cells.clotureCorrection).toBe("Fin 2025");
    expect(reopened.revision).toBe(2);
    expect(listRevisions(db, d.id).map((r) => r.revision)).toEqual([2, 1]);
  });

  it("refuses a save based on an outdated revision", () => {
    const d = createDocument(db, { templateId: tpl("eba", "ID-GSM-002").id });
    const data = getDocument(db, d.id)!.data;
    saveDocument(db, d.id, { data, expectedRevision: 1 });
    expect(() => saveDocument(db, d.id, { data, expectedRevision: 1 })).toThrow(ConflictError);
  });

  it("Duplicate copies values; register copy can start with cleared rows", () => {
    const mmq = listDocuments(db, eba().id).find((d) => d.title.startsWith("MMQ"))!;
    const copy = duplicateDocument(db, mmq.id);
    expect((getDocument(db, copy.id)!.data.zone_parc as TableValue).rows).toHaveLength(23);
    const cleared = duplicateDocument(db, mmq.id, { clearRows: true });
    expect((getDocument(db, cleared.id)!.data.zone_parc as TableValue).rows).toHaveLength(1);
    expect(getDocument(db, cleared.id)!.data.procedure_texte).toContain("IDENTIFICATION");
  });
});

describe("template versions", () => {
  it("a new template version does not change existing instances", () => {
    const v00 = tpl("eba", "ID-GSM-002");
    const d = createDocument(db, { templateId: v00.id });
    const def = structuredClone(getTemplate(db, v00.id)!.definition);
    def.cartouche.title = { ar: "مطلب تصليح", fr: "DEMANDE D'INTERVENTION (v01)" };
    const v01 = newTemplateVersion(db, v00.id, { version: "01", documentDate: "01/01/2026", definition: def });

    expect(getTemplate(db, v00.id)!.status).toBe("superseded");
    expect(tpl("eba", "ID-GSM-002").id).toBe(v01.id);
    expect(getDocument(db, d.id)!.templateId).toBe(v00.id);
    expect(listDocumentsForTemplateFamily(db, v00.familyId).map((r) => r.version)).toEqual(["00"]);
    expect(() => newTemplateVersion(db, v00.id, { version: "02", definition: def })).toThrow();
  });

  it("rejects an invalid template definition", () => {
    const v00 = tpl("eba", "ID-GSM-002");
    expect(() => newTemplateVersion(db, v00.id, { version: "01", definition: { schemaVersion: 1 } })).toThrow();
  });
});
