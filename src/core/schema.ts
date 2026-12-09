/**
 * Template definition schema.
 *
 * A template is pure data (JSON) owned by one client. The platform never
 * hard-codes a document code, a column set, a scale or a threshold: all of
 * that lives in the template definition below, so each client's copy can be
 * edited independently.
 */
import { z } from "zod";

/** Text in one language, or the same label in several languages (e.g. fr + ar). */
export const LText = z.union([z.string(), z.record(z.string(), z.string())]);
export type LText = z.infer<typeof LText>;

export const Dir = z.enum(["ltr", "rtl"]);
export type Dir = z.infer<typeof Dir>;

export const Option = z.object({
  value: z.string(),
  label: LText,
  /** Numeric score carried by the option (e.g. supplier criteria 0/5/15/25). */
  score: z.number().optional(),
});
export type Option = z.infer<typeof Option>;

export const FieldType = z.enum([
  "text",
  "longtext",
  "number",
  /** Number if it parses, otherwise kept as typed ("500 métre"). */
  "numberOrText",
  /** Strict calendar date, stored ISO yyyy-mm-dd. */
  "date",
  /** A date or free text ("Fin 2025", "Septembre 2025", "7 J"). Stored as typed. */
  "flexDate",
  /** Exactly one option. */
  "choice",
  /** Any number of options (checkbox group). */
  "multiChoice",
  /** Single yes/no tick. */
  "checkbox",
  /** Typed name (+ optional date); printed as an empty box when blank. */
  "signature",
  /** Computed from a formula over other keys in the same row / block. */
  "calculated",
]);
export type FieldType = z.infer<typeof FieldType>;

export const CalcFormat = z.enum(["number", "integer", "percent", "percent1", "text"]);

/** Visual rule for a calculated value, e.g. colour Priorité 1/2/3 as in the source. */
export const StyleRule = z.object({
  equals: z.union([z.number(), z.string()]),
  tone: z.enum(["red", "orange", "yellow", "green", "blue", "grey"]),
});

const fieldBase = {
  key: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "keys are identifiers usable in formulas"),
  label: LText,
  type: FieldType,
  options: z.array(Option).optional(),
  /** Lay options out horizontally (checkbox rows in Word forms). */
  inline: z.boolean().optional(),
  dir: Dir.optional(),
  placeholder: LText.optional(),
  help: LText.optional(),
  /** Safe formula (see core/formula.ts). Required when type = calculated. */
  formula: z.string().optional(),
  /** The formula exactly as written in the source file, shown to users. */
  sourceFormula: z.string().optional(),
  format: CalcFormat.optional(),
  /** Show the calculated cell empty when every input it references is blank. */
  blankWhenInputsBlank: z.boolean().optional(),
  styles: z.array(StyleRule).optional(),
  /** Display format for date / flexDate values that are real dates. */
  dateFormat: z.enum(["dd/mm/yyyy", "mmm-yy", "mm-dd-yy"]).optional(),
  /** Number of text lines suggested by the source (dotted lines). */
  lines: z.number().int().positive().optional(),
};

export const Field = z.object(fieldBase);
export type Field = z.infer<typeof Field>;

export const Column = z.object({
  ...fieldBase,
  width: z.string().optional(),
  hidden: z.boolean().optional(),
  /** Value on one row spans the following blank rows (Excel merged cells, e.g. "Activité"). */
  mergeDown: z.boolean().optional(),
});
export type Column = z.infer<typeof Column>;

export const HeaderGroup = z.object({ label: LText, span: z.number().int().positive() });

const blockBase = {
  id: z.string().regex(/^[A-Za-z_][A-Za-z0-9_-]*$/),
  dir: Dir.optional(),
};

export const HeadingBlock = z.object({
  ...blockBase,
  kind: z.literal("heading"),
  text: LText,
  level: z.number().int().min(1).max(4).default(2),
});

/** Fixed text that the user cannot change (legends, instructions, criteria descriptions). */
export const StaticBlock = z.object({
  ...blockBase,
  kind: z.literal("static"),
  text: LText,
  tone: z.enum(["plain", "legend", "note"]).optional(),
});

/** Narrative text written in the instance (procedure sections, analysis, comments). */
export const RichTextBlock = z.object({
  ...blockBase,
  kind: z.literal("richtext"),
  label: LText.optional(),
  /** Default text copied into a new instance. */
  initial: z.string().optional(),
  minLines: z.number().int().positive().optional(),
});

export const FieldsBlock = z.object({
  ...blockBase,
  kind: z.literal("fields"),
  title: LText.optional(),
  columns: z.number().int().min(1).max(4).default(1),
  fields: z.array(Field).min(1),
});

/** Editable table / register. Columns are a template property, never a platform constant. */
export const TableBlock = z.object({
  ...blockBase,
  kind: z.literal("table"),
  title: LText.optional(),
  headerGroups: z.array(HeaderGroup).optional(),
  columns: z.array(Column).min(1),
  /** Empty rows a new instance starts with (e.g. the 9 printed rows of a fiche). */
  initialRows: z.number().int().min(0).default(1),
  /** Rows provided by the template itself (e.g. criteria scales). */
  templateRows: z.array(z.record(z.string(), z.unknown())).optional(),
  /** If true, rows cannot be added or removed in an instance. */
  fixedRows: z.boolean().optional(),
  /**
   * Reference table owned by the template (criteria scales, legends): rows come
   * from templateRows, are shown read-only and are not stored in instances.
   */
  readOnly: z.boolean().optional(),
});

export const ChecklistBlock = z.object({
  ...blockBase,
  kind: z.literal("checklist"),
  title: LText.optional(),
  domainLabel: LText.default("Domaine"),
  itemLabel: LText.default("Critère"),
  options: z.array(Option).min(2),
  observations: z.boolean().default(true),
  groups: z.array(
    z.object({
      label: LText,
      items: z.array(z.object({ id: z.string(), text: LText })).min(1),
    }),
  ),
  /** Rate = count(numerator) / count(any of denominator). */
  rate: z
    .object({
      label: LText,
      numerator: z.string(),
      denominator: z.array(z.string()),
      format: CalcFormat.default("percent"),
    })
    .optional(),
});

/** Two-dimensional grid: template rows × columns (fixed by template or added per instance). */
export const MatrixBlock = z.object({
  ...blockBase,
  kind: z.literal("matrix"),
  title: LText.optional(),
  cornerLabel: LText.optional(),
  rows: z.array(z.object({ id: z.string(), label: LText, type: FieldType.optional() })).min(1),
  columns: z.array(z.object({ id: z.string(), label: LText })).default([]),
  /** Instances may add their own columns (e.g. one per person evaluated). */
  instanceColumns: z.boolean().default(false),
  newColumnLabel: LText.optional(),
  /** Sub-cells per column (e.g. Niveau exigé | Note). Defaults to one text cell. */
  cell: z.array(Column).optional(),
});

/** Bordered group of blocks (nested boxes in Word forms). */
export type SectionBlockT = {
  id: string;
  dir?: Dir;
  kind: "section";
  title?: LText;
  blocks: Block[];
};
export const SectionBlock: z.ZodType<SectionBlockT> = z.lazy(() =>
  z.object({
    ...blockBase,
    kind: z.literal("section"),
    title: LText.optional(),
    blocks: z.array(Block),
  }),
) as z.ZodType<SectionBlockT>;

export type Block =
  | z.infer<typeof HeadingBlock>
  | z.infer<typeof StaticBlock>
  | z.infer<typeof RichTextBlock>
  | z.infer<typeof FieldsBlock>
  | z.infer<typeof TableBlock>
  | z.infer<typeof ChecklistBlock>
  | z.infer<typeof MatrixBlock>
  | SectionBlockT;

export const Block: z.ZodType<Block> = z.lazy(() =>
  z.union([
    HeadingBlock,
    StaticBlock,
    RichTextBlock,
    FieldsBlock,
    TableBlock,
    ChecklistBlock,
    MatrixBlock,
    SectionBlock,
  ]),
) as z.ZodType<Block>;

export type TableBlockT = z.infer<typeof TableBlock>;
export type FieldsBlockT = z.infer<typeof FieldsBlock>;
export type ChecklistBlockT = z.infer<typeof ChecklistBlock>;
export type MatrixBlockT = z.infer<typeof MatrixBlock>;
export type RichTextBlockT = z.infer<typeof RichTextBlock>;

export const Orientation = z.enum(["portrait", "landscape"]);

export const Tab = z.object({
  id: z.string(),
  name: LText,
  orientation: Orientation.optional(),
  dir: Dir.optional(),
  blocks: z.array(Block),
});
export type Tab = z.infer<typeof Tab>;

export const DocumentKind = z.enum([
  "form", // one event / object per instance
  "register", // one living table, rows added over time
  "matrix", // scored analysis with formulas and criteria tabs
  "procedure", // narrative controlled document
  "planner",
  "report",
]);
export type DocumentKind = z.infer<typeof DocumentKind>;

export const TemplateDefinition = z.object({
  schemaVersion: z.literal(1),
  kind: DocumentKind,
  /** Languages labels are written in, in display order (e.g. ["fr", "ar"]). */
  languages: z.array(z.string()).min(1).default(["fr"]),
  page: z.object({
    orientation: Orientation.default("portrait"),
    dir: Dir.default("ltr"),
  }),
  cartouche: z.object({
    title: LText,
    /** Extra cartouche lines exactly as printed in the source (e.g. "PAGE : 1/1"). */
    extra: z.array(z.string()).optional(),
  }),
  /** Template-level notes for the consultant (provenance, open questions). Not printed. */
  notes: z.array(z.string()).optional(),
  tabs: z.array(Tab).min(1),
});
export type TemplateDefinition = z.infer<typeof TemplateDefinition>;

export function parseTemplateDefinition(input: unknown): TemplateDefinition {
  const def = TemplateDefinition.parse(input);
  assertUniqueIds(def);
  return def;
}

/** Block ids key the instance data, so they must be unique across the whole template. */
function assertUniqueIds(def: TemplateDefinition) {
  const seen = new Set<string>();
  const visit = (blocks: Block[]) => {
    for (const b of blocks) {
      if (seen.has(b.id)) throw new Error(`Duplicate block id "${b.id}"`);
      seen.add(b.id);
      if (b.kind === "section") visit(b.blocks);
      if (b.kind === "table") uniqueKeys(b.id, b.columns.map((c) => c.key));
      if (b.kind === "fields") uniqueKeys(b.id, b.fields.map((f) => f.key));
      if (b.kind === "checklist")
        uniqueKeys(b.id, b.groups.flatMap((g) => g.items.map((i) => i.id)));
    }
  };
  for (const t of def.tabs) visit(t.blocks);
}

function uniqueKeys(blockId: string, keys: string[]) {
  const s = new Set<string>();
  for (const k of keys) {
    if (s.has(k)) throw new Error(`Duplicate key "${k}" in block "${blockId}"`);
    s.add(k);
  }
}

/** Depth-first list of every block in a template (sections flattened). */
export function allBlocks(def: TemplateDefinition): Block[] {
  const out: Block[] = [];
  const visit = (blocks: Block[]) => {
    for (const b of blocks) {
      out.push(b);
      if (b.kind === "section") visit(b.blocks);
    }
  };
  for (const t of def.tabs) visit(t.blocks);
  return out;
}
