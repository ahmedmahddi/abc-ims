import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkTemplateText } from "@/core/check";
import { openDb } from "@/db/client";
import { seedFrom } from "@/db/seed";
import { ConflictError, getClientBySlug, getTemplate, listTemplates, newTemplateVersion } from "@/db/repo";

const SEED = path.join(process.cwd(), "seed/clients");
const base = () => ({
  schemaVersion: 1,
  kind: "form",
  page: { orientation: "portrait", dir: "ltr" },
  cartouche: { title: "T" },
  tabs: [{ id: "main", name: "F", blocks: [] as unknown[] }],
});
const withBlocks = (...blocks: unknown[]) => {
  const d = base();
  d.tabs[0].blocks = blocks;
  return JSON.stringify(d, null, 2);
};
const problems = (text: string) => {
  const r = checkTemplateText(text);
  if (r.ok) throw new Error("expected problems");
  return r.problems;
};

describe("template checker", () => {
  it("accepts every seed template", () => {
    for (const c of fs.readdirSync(SEED)) {
      const dir = path.join(SEED, c, "templates");
      for (const f of fs.readdirSync(dir)) {
        const t = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
        const r = checkTemplateText(JSON.stringify(t.definition));
        expect(r.ok, `${c}/${f}: ${r.ok ? "" : JSON.stringify(r.problems)}`).toBe(true);
      }
    }
  });

  it("points at the line of a JSON syntax error", () => {
    const [p] = problems('{\n  "schemaVersion": 1,\n  "kind": "form",,\n}');
    expect(p.path).toMatch(/^ligne 3/);
  });

  it("explains a bad block instead of a vague union error", () => {
    const [p] = problems(withBlocks({ id: "t", kind: "table", columns: [{ key: "a b", label: "A", type: "text" }] }));
    expect(p.path).toBe("tabs[0].blocks[0].columns[0].key");
    expect(p.message).toMatch(/identifiers/);
  });

  it("names an unknown block kind and finds errors inside sections", () => {
    expect(problems(withBlocks({ id: "x", kind: "tableau" }))[0].message).toMatch(/type de bloc inconnu \(tableau\)/);
    const [p] = problems(withBlocks({ id: "s", kind: "section", blocks: [{ id: "h", kind: "heading" }] }));
    expect(p.path).toBe("tabs[0].blocks[0].blocks[0].text");
  });

  it("checks formulas: syntax, functions and names", () => {
    const table = (formula: string) =>
      withBlocks({ id: "t", kind: "table", columns: [
        { key: "g", label: "G", type: "number" },
        { key: "c", label: "C", type: "calculated", formula },
      ] });
    expect(checkTemplateText(table("g*2")).ok).toBe(true);
    expect(problems(table("g*f"))[0].message).toMatch(/nom inconnu f/);
    expect(problems(table("FOO(g)"))[0].message).toMatch(/Unknown function/);
    expect(problems(table("(g+1"))[0].message).toMatch(/Missing \)/);
  });

  it("lets a fields formula use checklist rates", () => {
    const text = withBlocks(
      { id: "insp", kind: "checklist", options: [{ value: "C", label: "C" }, { value: "NC", label: "NC" }],
        groups: [{ label: "G", items: [{ id: "i1", text: "x" }] }], rate: { label: "Taux", numerator: "C", denominator: ["C", "NC"] } },
      { id: "tot", kind: "fields", fields: [{ key: "global", label: "Global", type: "calculated", formula: "rate_insp" }] },
    );
    expect(checkTemplateText(text).ok).toBe(true);
  });

  it("refuses duplicate block ids and a whole template file pasted by mistake", () => {
    const h = { id: "h", kind: "heading", text: "x" };
    expect(problems(withBlocks(h, h))[0].message).toMatch(/Duplicate block id/);
    expect(problems(JSON.stringify({ code: "X", definition: base() }))[0].message).toMatch(/definition/);
  });
});

describe("publishing a template version", () => {
  it("refuses a second publish from the same base version", () => {
    const db = openDb(":memory:");
    seedFrom(db, SEED);
    const eba = getClientBySlug(db, "eba")!;
    const t = listTemplates(db, eba.id)[0];
    const def = getTemplate(db, t.id)!.definition;
    const v2 = newTemplateVersion(db, t.id, { version: "01", definition: def });
    expect(() => newTemplateVersion(db, t.id, { version: "01", definition: def })).toThrow(ConflictError);
    expect(listTemplates(db, eba.id).find((x) => x.familyId === t.familyId)!.id).toBe(v2.id);
  });
});
