/**
 * Instance data: the values a user enters in a document created from a template.
 *
 * Data is keyed by block id. The template is never modified by an instance and
 * an instance never feeds defaults back into its template.
 */
import { nanoid } from "nanoid";
import {
  allBlocks,
  type Block,
  type ChecklistBlockT,
  type Column,
  type Field,
  type MatrixBlockT,
  type TableBlockT,
  type TemplateDefinition,
} from "./schema";
import { evaluate, FormulaError, isBlank, references, type Value } from "./formula";

export type CellValue = string | number | boolean | string[] | null;
export type Row = { id: string; cells: Record<string, CellValue> };
export type TableValue = { rows: Row[] };
export type FieldsValue = Record<string, CellValue>;
export type ChecklistValue = Record<string, { mark?: string | null; obs?: string }>;
export type MatrixValue = {
  columns: { id: string; label: string }[];
  cells: Record<string, Record<string, Record<string, CellValue>>>;
};
export type InstanceData = Record<string, unknown>;

export const newRowId = () => nanoid(10);

export function emptyRow(columns: Column[]): Row {
  const cells: Record<string, CellValue> = {};
  for (const c of columns) if (c.type !== "calculated") cells[c.key] = emptyValue(c);
  return { id: newRowId(), cells };
}

export function emptyValue(f: Field | Column): CellValue {
  if (f.type === "multiChoice") return [];
  if (f.type === "checkbox") return false;
  return null;
}

function emptyBlockValue(b: Block): unknown {
  switch (b.kind) {
    case "fields":
      return Object.fromEntries(b.fields.filter((f) => f.type !== "calculated").map((f) => [f.key, emptyValue(f)]));
    case "table":
      if (b.readOnly) return undefined;
      return {
        rows: [
          ...(b.templateRows ?? []).map((r) => ({ id: newRowId(), cells: { ...(r as Record<string, CellValue>) } })),
          ...Array.from({ length: b.initialRows }, () => emptyRow(b.columns)),
        ],
      } satisfies TableValue;
    case "checklist":
      return {} satisfies ChecklistValue;
    case "matrix":
      return { columns: [], cells: {} } satisfies MatrixValue;
    case "richtext":
      return b.initial ?? "";
    default:
      return undefined;
  }
}

/** "New": an empty instance built from the template. */
export function emptyInstance(def: TemplateDefinition): InstanceData {
  const data: InstanceData = {};
  for (const b of allBlocks(def)) {
    const v = emptyBlockValue(b);
    if (v !== undefined) data[b.id] = v;
  }
  return data;
}

/**
 * "Duplicate": a copy of an instance with its values. For registers the user
 * may choose to clear the rows (start a new year with the same structure).
 */
export function duplicateData(
  def: TemplateDefinition,
  data: InstanceData,
  opts: { clearRows?: boolean } = {},
): InstanceData {
  const copy = structuredClone(data);
  for (const b of allBlocks(def)) {
    if (b.kind === "table" && !b.readOnly) {
      const tv = copy[b.id] as TableValue | undefined;
      if (tv) {
        tv.rows = opts.clearRows
          ? (emptyBlockValue(b) as TableValue).rows
          : tv.rows.map((r) => ({ ...r, id: newRowId() }));
      }
    }
  }
  return copy;
}

/** Fill in anything missing (e.g. data saved before a block existed) without dropping values. */
export function withDefaults(def: TemplateDefinition, data: InstanceData): InstanceData {
  const out = { ...data };
  for (const b of allBlocks(def)) {
    if (out[b.id] === undefined) {
      const v = emptyBlockValue(b);
      if (v !== undefined) out[b.id] = v;
    }
  }
  return out;
}

// ---------------------------------------------------------------- calculations

export type Computed = {
  value: Value;
  error?: string;
  /** A historical value typed in the source, kept as is instead of the formula result. */
  typed?: boolean;
};

/**
 * Compute calculated columns of one row, in column order, so a later column can
 * use an earlier calculated one (C1 → Priorité 1).
 */
export function computeRow(
  columns: (Column | Field)[],
  cells: Record<string, CellValue>,
  extraScope: Record<string, unknown> = {},
): Record<string, Computed> {
  const scope: Record<string, unknown> = { ...extraScope };
  for (const c of columns) scope[c.key] = cells[c.key] ?? null;
  const out: Record<string, Computed> = {};
  for (const c of columns) {
    if (c.type !== "calculated" || !c.formula) continue;
    const typedValue = cells[c.key];
    if (!isBlank(typedValue as Value)) {
      // Imported historical value: show exactly as typed, never overwrite.
      out[c.key] = { value: typedValue as Value, typed: true };
      scope[c.key] = typedValue;
      continue;
    }
    if (c.blankWhenInputsBlank) {
      const refs = references(c.formula).filter((r) => Object.hasOwn(scope, r));
      if (refs.every((r) => isBlank(scope[r] as Value))) {
        out[c.key] = { value: null };
        scope[c.key] = null;
        continue;
      }
    }
    try {
      const v = evaluate(c.formula, scope);
      out[c.key] = { value: v };
      scope[c.key] = v;
    } catch (e) {
      const msg = e instanceof FormulaError ? e.message : "Erreur de calcul";
      out[c.key] = { value: null, error: msg };
      scope[c.key] = null;
    }
  }
  return out;
}

export function computeTable(b: TableBlockT, v: TableValue) {
  return v.rows.map((r) => computeRow(b.columns, r.cells));
}

export function checklistRate(b: ChecklistBlockT, v: ChecklistValue | undefined) {
  if (!b.rate) return null;
  let num = 0;
  let den = 0;
  for (const g of b.groups)
    for (const i of g.items) {
      const m = v?.[i.id]?.mark;
      if (!m) continue;
      if (b.rate.denominator.includes(m)) den++;
      if (m === b.rate.numerator) num++;
    }
  return { numerator: num, denominator: den, value: den === 0 ? null : num / den };
}

/**
 * Document-level values usable in formulas of a fields block, e.g. the global
 * rate of an inspection report = AVERAGE(rate_admin, rate_parc). Each checklist
 * with a rate is exposed as "rate_<blockId>".
 */
export function documentScope(def: TemplateDefinition, data: InstanceData): Record<string, unknown> {
  const scope: Record<string, unknown> = {};
  for (const b of allBlocks(def)) {
    if (b.kind === "checklist" && b.rate) {
      scope[`rate_${b.id}`] = checklistRate(b, data[b.id] as ChecklistValue | undefined)?.value ?? null;
    }
  }
  return scope;
}

export function matrixColumns(b: MatrixBlockT, v: MatrixValue | undefined) {
  return [...b.columns, ...(b.instanceColumns ? (v?.columns ?? []) : [])];
}

// ---------------------------------------------------------------- display

const MONTHS_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Render a stored value for display / print. Text is always shown exactly as typed. */
export function formatValue(f: Field | Column, v: unknown): string {
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) {
    return v.map((x) => optionText(f, x)).join(", ");
  }
  if (f.type === "choice") return optionText(f, String(v));
  if (f.type === "checkbox") return v ? "☒" : "☐";
  if ((f.type === "date" || f.type === "flexDate") && typeof v === "string") {
    const m = ISO_DATE.exec(v);
    if (m) {
      const [, y, mo, d] = m;
      if (f.dateFormat === "mmm-yy") return `${MONTHS_FR[Number(mo) - 1]}-${y.slice(2)}`;
      if (f.dateFormat === "mm-dd-yy") return `${mo}-${d}-${y.slice(2)}`;
      return `${d}/${mo}/${y}`;
    }
    return v;
  }
  if (typeof v === "number") {
    switch (f.format) {
      case "percent": return `${Math.round(v * 100)}%`;
      case "percent1": return `${(v * 100).toFixed(1)}%`;
      case "integer": return String(Math.round(v));
      default: return String(Math.round(v * 10000) / 10000);
    }
  }
  return String(v);
}

function optionText(f: Field | Column, value: string): string {
  const o = f.options?.find((x) => x.value === value);
  if (!o) return value;
  return typeof o.label === "string" ? o.label : Object.values(o.label).join(" / ");
}

/** Accent-insensitive, Arabic-diacritic-insensitive search key. */
export function searchKey(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // Latin accents
    .replace(/[ً-ٰٟـ]/g, "") // Arabic harakat, superscript alef, tatweel
    .replace(/[إأآ]/g, "ا")
    .toLowerCase()
    .replace(/[-_'’./]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
