import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { allBlocks, parseTemplateDefinition } from "@/core/schema";
import { checklistRate, computeRow, documentScope, duplicateData, emptyInstance, formatValue, searchKey, type TableValue } from "@/core/instance";
import { references } from "@/core/formula";

const SEED = path.join(__dirname, "..", "seed", "clients");
const templateFiles = fs
  .readdirSync(SEED)
  .flatMap((c) => {
    const d = path.join(SEED, c, "templates");
    return fs.existsSync(d) ? fs.readdirSync(d).map((f) => path.join(d, f)) : [];
  });

describe("seed templates", () => {
  it.each(templateFiles.map((f) => [path.relative(SEED, f), f]))("%s is a valid definition", (_, f) => {
    const t = JSON.parse(fs.readFileSync(f, "utf8"));
    const def = parseTemplateDefinition(t.definition);
    // Every formula only references keys of its own table.
    for (const b of allBlocks(def)) {
      if (b.kind !== "table") continue;
      const keys = new Set(b.columns.map((c) => c.key));
      for (const c of b.columns.filter((c) => c.type === "calculated")) {
        for (const r of references(c.formula!)) expect(keys.has(r), `${b.id}.${c.key} → ${r}`).toBe(true);
      }
    }
  });

  it("keeps each client's copy independent (same code, different definitions)", () => {
    const eba = JSON.parse(fs.readFileSync(path.join(SEED, "eba/templates/ID-QSE-008.json"), "utf8"));
    const mts = JSON.parse(fs.readFileSync(path.join(SEED, "mts/templates/ID-QSE-008.json"), "utf8"));
    expect(eba.code).toBe(mts.code);
    expect(eba.documentDate).not.toBe(mts.documentDate);
  });

  it("contains no phone numbers, CIN-like ids or PIN codes", () => {
    const all = fs.readdirSync(SEED, { recursive: true }) as string[];
    for (const rel of all.filter((f) => f.endsWith(".json"))) {
      const text = fs.readFileSync(path.join(SEED, rel), "utf8");
      expect(text, rel).not.toMatch(/\b\d{8}\b/); // Tunisian phones and CIN are 8 digits
      expect(text, rel).not.toMatch(/\bPIN\b/i);
    }
  });
});

const load = (rel: string) => parseTemplateDefinition(JSON.parse(fs.readFileSync(path.join(SEED, rel), "utf8")).definition);

describe("instances", () => {
  it("New creates the source's empty rows and no values", () => {
    const def = load("eba/templates/ID-QSE-012.json");
    const data = emptyInstance(def);
    expect(Object.keys(data)).toEqual(["reg_audit", "reg_indicateurs", "reg_produit", "reg_urgence", "reg_veille"]);
    expect((data.reg_veille as TableValue).rows).toHaveLength(1);
  });

  it("Duplicate copies values, and can clear register rows", () => {
    const def = load("eba/templates/ID-QSE-012.json");
    const data = emptyInstance(def);
    (data.reg_audit as TableValue).rows[0].cells.designation = "Constat";
    const copy = duplicateData(def, data);
    expect((copy.reg_audit as TableValue).rows[0].cells.designation).toBe("Constat");
    expect((copy.reg_audit as TableValue).rows[0].id).not.toBe((data.reg_audit as TableValue).rows[0].id);
    const cleared = duplicateData(def, data, { clearRows: true });
    expect((cleared.reg_audit as TableValue).rows[0].cells.designation).toBeNull();
  });

  it("read-only criteria tables are not stored in instances", () => {
    const def = load("mts/templates/ID-ACH-007.json");
    expect(emptyInstance(def)).not.toHaveProperty("criteres");
  });

  it("ID-ACH-007 Moyenne = SUM(5 notes)/125, shown as %", () => {
    const def = load("mts/templates/ID-ACH-007.json");
    const table = allBlocks(def).find((b) => b.id === "commandes");
    if (table?.kind !== "table") throw new Error();
    const r = computeRow(table.columns, { prix: "25", delais: "25", paiement: "15", qualite: "25", sstEnv: "25" });
    expect(r.moyenne.value).toBeCloseTo(115 / 125);
    expect(formatValue(table.columns.find((c) => c.key === "moyenne")!, r.moyenne.value)).toBe("92%");
    expect(computeRow(table.columns, {}).moyenne.value).toBeNull(); // empty row stays empty
  });

  it("keeps a historical typed value instead of the formula result", () => {
    const def = load("mts/templates/ID-ACH-007.json");
    const table = allBlocks(def).find((b) => b.id === "commandes");
    if (table?.kind !== "table") throw new Error();
    const r = computeRow(table.columns, { prix: "5", moyenne: 0.92 });
    expect(r.moyenne).toEqual({ value: 0.92, typed: true });
  });

  it("flexible dates keep text and format real dates", () => {
    const col = { key: "d", label: "Date", type: "flexDate" as const };
    expect(formatValue(col, "Fin 2025")).toBe("Fin 2025");
    expect(formatValue(col, "2025-09-25")).toBe("25/09/2025");
    expect(formatValue({ ...col, dateFormat: "mmm-yy" as const }, "2025-11-01")).toBe("nov.-25");
  });

  it("checklist rate = conformes / (conformes + non conformes)", () => {
    const block = {
      id: "admin", kind: "checklist" as const, domainLabel: "Domaine", itemLabel: "Critère", observations: true,
      options: [{ value: "c", label: "Conforme" }, { value: "nc", label: "Non conforme" }],
      groups: [{ label: "Électricité", items: [{ id: "a", text: "A" }, { id: "b", text: "B" }, { id: "x", text: "X" }] }],
      rate: { label: "Taux", numerator: "c", denominator: ["c", "nc"], format: "percent" as const },
    };
    expect(checklistRate(block, { a: { mark: "c" }, b: { mark: "nc" } })).toEqual({ numerator: 1, denominator: 2, value: 0.5 });
  });

  it("ID-QSE-007: section rates and global rate = average of the two (as practised)", () => {
    const def = load("eba/templates/ID-QSE-007.json");
    const data = emptyInstance(def);
    const admin = allBlocks(def).find((b) => b.id === "admin");
    const parc = allBlocks(def).find((b) => b.id === "parc");
    if (admin?.kind !== "checklist" || parc?.kind !== "checklist") throw new Error();
    // June 2025 figures: Admin 16/24, Parc 19/42 → 66% / 45% → global 55.5%
    const mark = (b: typeof admin, conformes: number, total: number) =>
      Object.fromEntries(b.groups.flatMap((g) => g.items).slice(0, total).map((it, i) => [it.id, { mark: i < conformes ? "C" : "NC" }]));
    data.admin = mark(admin, 16, 24);
    data.parc = mark(parc, 19, 42);
    const scope = documentScope(def, data);
    expect(scope.rate_admin).toBeCloseTo(16 / 24);
    expect(scope.rate_parc).toBeCloseTo(19 / 42);
    const global = allBlocks(def).find((b) => b.id === "global");
    if (global?.kind !== "fields") throw new Error();
    const r = computeRow(global.fields, {}, scope);
    expect(r.tauxGlobal.value).toBeCloseTo((16 / 24 + 19 / 42) / 2);
    expect(computeRow(global.fields, {}, documentScope(def, emptyInstance(def))).tauxGlobal.value).toBeNull();
  });

  it("search ignores French accents and Arabic diacritics", () => {
    expect(searchKey("Fiche de traitement de non-conformité")).toContain("conformite");
    expect(searchKey("مُطْلَب تصليح")).toBe(searchKey("مطلب تصليح"));
  });
});
