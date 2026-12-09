/**
 * Template checker for the consultant's editor: turns JSON text into a
 * definition, or into a list of readable problems (path + message), without
 * throwing. Runs in the browser (live check) and on the server (publish).
 */
import type { z } from "zod";
import { FormulaError, references } from "./formula";
import {
  allBlocks, ChecklistBlock, FieldsBlock, HeadingBlock, MatrixBlock, parseTemplateDefinition, RichTextBlock,
  StaticBlock, TableBlock, TemplateDefinition, type Column, type Field,
} from "./schema";

export type Problem = { path: string; message: string };
export type CheckResult = { ok: true; definition: TemplateDefinition; warnings: Problem[] } | { ok: false; problems: Problem[] };

const BLOCK_SCHEMAS: Record<string, z.ZodType> = {
  heading: HeadingBlock, static: StaticBlock, richtext: RichTextBlock, fields: FieldsBlock,
  table: TableBlock, checklist: ChecklistBlock, matrix: MatrixBlock,
};

function pathText(path: PropertyKey[]) {
  return path.reduce<string>((s, k) => (typeof k === "number" ? `${s}[${k}]` : s ? `${s}.${String(k)}` : String(k)), "") || "(racine)";
}

function at(value: unknown, path: PropertyKey[]): unknown {
  return path.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<PropertyKey, unknown>)[k] : undefined), value);
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Zod reports a bad block as "invalid input" for the whole union; re-check it against its own kind to say what is wrong. */
function explain(input: unknown, issues: z.core.$ZodIssue[], prefix: PropertyKey[] = []): Problem[] {
  return issues.flatMap((i) => {
    const path = [...prefix, ...i.path];
    const isBlock = i.path.length >= 2 && i.path[i.path.length - 2] === "blocks" && typeof i.path[i.path.length - 1] === "number";
    if (i.code === "invalid_union" && isBlock) return explainBlock(at(input, i.path), path);
    if (i.code === "invalid_union") return [{ path: pathText(path), message: "texte attendu, ou un texte par langue comme {\"fr\": \"…\", \"ar\": \"…\"}" }];
    return [{ path: pathText(path), message: i.message }];
  });
}

function explainBlock(b: unknown, path: PropertyKey[]): Problem[] {
  if (!isObj(b)) return [{ path: pathText(path), message: "un bloc doit être un objet {\"id\": …, \"kind\": …}" }];
  const kind = b.kind;
  if (kind === "section") {
    const out: Problem[] = [];
    if (typeof b.id !== "string" || !/^[A-Za-z_][A-Za-z0-9_-]*$/.test(b.id)) out.push({ path: pathText([...path, "id"]), message: "identifiant invalide" });
    if (!Array.isArray(b.blocks)) out.push({ path: pathText([...path, "blocks"]), message: "doit être une liste de blocs" });
    else b.blocks.forEach((c, n) => out.push(...explainBlock(c, [...path, "blocks", n])));
    return out.length ? out : [{ path: pathText(path), message: "section invalide" }];
  }
  const schema = typeof kind === "string" ? BLOCK_SCHEMAS[kind] : undefined;
  if (!schema) {
    return [{ path: pathText([...path, "kind"]), message: `type de bloc inconnu (${String(kind)}). Types possibles : ${[...Object.keys(BLOCK_SCHEMAS), "section"].join(", ")}` }];
  }
  const r = schema.safeParse(b);
  return r.success ? [] : explain(b, r.error.issues, path);
}

function jsonError(text: string, e: unknown): Problem {
  const msg = e instanceof Error ? e.message : String(e);
  const pos = /position (\d+)/.exec(msg);
  if (pos) {
    const before = text.slice(0, Number(pos[1]));
    const line = before.split("\n").length;
    const col = before.length - before.lastIndexOf("\n");
    return { path: `ligne ${line}, colonne ${col}`, message: `JSON invalide : ${msg}` };
  }
  return { path: "(JSON)", message: `JSON invalide : ${msg}` };
}

/** Formulas: syntax, known functions, and names that exist where the formula runs. */
function formulaProblems(def: TemplateDefinition): Problem[] {
  const out: Problem[] = [];
  const docNames = allBlocks(def).filter((b) => b.kind === "checklist" && b.rate).map((b) => `rate_${b.id}`);
  const check = (where: string, items: (Field | Column)[], extra: string[] = []) => {
    const names = new Set([...items.map((c) => c.key), ...extra]);
    for (const c of items) {
      if (c.type !== "calculated") continue;
      const p = `${where}.${c.key}`;
      if (!c.formula) {
        out.push({ path: p, message: "champ calculé sans formule" });
        continue;
      }
      try {
        const unknown = references(c.formula).filter((r) => !names.has(r));
        if (unknown.length) out.push({ path: p, message: `formule « ${c.formula} » : nom inconnu ${unknown.join(", ")}` });
      } catch (e) {
        if (!(e instanceof FormulaError)) throw e;
        out.push({ path: p, message: `formule « ${c.formula} » : ${e.message}` });
      }
    }
  };
  for (const b of allBlocks(def)) {
    if (b.kind === "table") check(`bloc ${b.id}`, b.columns);
    if (b.kind === "fields") check(`bloc ${b.id}`, b.fields, docNames);
    if (b.kind === "matrix" && b.cell) check(`bloc ${b.id}`, b.cell);
  }
  return out;
}

export function checkTemplateText(text: string): CheckResult {
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch (e) {
    return { ok: false, problems: [jsonError(text, e)] };
  }
  if (input && typeof input === "object" && "definition" in input && !("tabs" in input)) {
    return {
      ok: false,
      problems: [{ path: "(racine)", message: "Collez seulement le contenu de « definition » ; code, titre, version et date se règlent au-dessus." }],
    };
  }
  const parsed = TemplateDefinition.safeParse(input);
  if (!parsed.success) return { ok: false, problems: explain(input, parsed.error.issues) };
  let def: TemplateDefinition;
  try {
    def = parseTemplateDefinition(input);
  } catch (e) {
    return { ok: false, problems: [{ path: "(identifiants)", message: e instanceof Error ? e.message : String(e) }] };
  }
  const problems = formulaProblems(def);
  if (problems.length) return { ok: false, problems };
  const warnings: Problem[] = [];
  for (const b of allBlocks(def)) {
    if (b.kind === "table" && b.readOnly && !b.templateRows?.length) {
      warnings.push({ path: `bloc ${b.id}`, message: "tableau en lecture seule sans lignes (templateRows) : il sera vide" });
    }
  }
  return { ok: true, definition: def, warnings };
}
