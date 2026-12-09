/**
 * Fidelity check against the source workbook: every C1 / Priorité computed by
 * the platform equals the value Excel cached in EBA's MMQ-QSE-002.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTemplateDefinition, allBlocks } from "@/core/schema";
import { computeRow, type TableValue } from "@/core/instance";
import { references } from "@/core/formula";

const SEED = path.join(__dirname, "..", "seed", "clients", "eba");
const def = parseTemplateDefinition(JSON.parse(fs.readFileSync(path.join(SEED, "templates/MMQ-QSE-002.json"), "utf8")).definition);
const doc = JSON.parse(fs.readFileSync(path.join(SEED, "documents/MMQ-QSE-002-2025.json"), "utf8"));
const cached: Record<string, Record<string, number | null>[]> = JSON.parse(
  fs.readFileSync(path.join(__dirname, "fixtures/mmq-qse-002-excel-cached.json"), "utf8"),
);

describe("MMQ-QSE-002 formulas match Excel", () => {
  for (const [blockId, rows] of Object.entries(cached)) {
    it(blockId, () => {
      const block = allBlocks(def).find((b) => b.id === blockId);
      if (block?.kind !== "table") throw new Error(blockId);
      const tv = doc.data[blockId] as TableValue;
      expect(tv.rows).toHaveLength(rows.length);
      let compared = 0;
      tv.rows.forEach((row, i) => {
        const computed = computeRow(block.columns, row.cells);
        for (const [key, excel] of Object.entries(rows[i])) {
          if (excel === null) continue;
          if (computed[key].value === null) {
            // Documented default: left empty when the inputs are empty, where Excel shows 0 (C) or 3 (Priorité).
            const col = block.columns.find((c) => c.key === key)!;
            const deps = references(col.formula!);
            const inputsEmpty = deps.every((d) => (rows[i][d] ?? 0) === 0 && (row.cells[d] ?? null) === null);
            expect(inputsEmpty, `${blockId} row ${i + 1} ${key} empty although inputs are filled`).toBe(true);
            continue;
          }
          expect(computed[key].value, `${blockId} row ${i + 1} ${key}`).toBeCloseTo(excel as number, 6);
          compared++;
        }
      });
      expect(compared).toBeGreaterThan(0);
    });
  }
});
