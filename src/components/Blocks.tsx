"use client";


import type { Block, ChecklistBlockT, FieldsBlockT, MatrixBlockT, TableBlockT } from "@/core/schema";
import {
  checklistRate,
  computeRow,
  emptyRow,
  formatValue,
  matrixColumns,
  newRowId,
  type CellValue,
  type ChecklistValue,
  type FieldsValue,
  type MatrixValue,
  type Row,
  type TableValue,
} from "@/core/instance";
import { FieldInput } from "./FieldInput";
import { LText, plain } from "./LText";

export type BlockProps<B, V> = {
  block: B;
  value: V;
  onChange: (v: V) => void;
  readOnly: boolean;
  langs: string[];
};

type AnyProps = {
  block: Block;
  data: Record<string, unknown>;
  setBlock: (id: string, v: unknown) => void;
  readOnly: boolean;
  langs: string[];
  /** Document-level formula scope (see documentScope). */
  scope?: Record<string, unknown>;
};

/** Render any block of a template, reading / writing its value in the instance data. */
export function BlockView({ block, data, setBlock, readOnly, langs, scope }: AnyProps) {
  const common = { readOnly, langs };
  const set = (v: unknown) => setBlock(block.id, v);
  const dir = block.dir;
  switch (block.kind) {
    case "heading": {
      const H = `h${Math.min(block.level + 1, 5)}` as "h2";
      return <H className="doc-heading" dir={dir}><LText text={block.text} langs={langs} /></H>;
    }
    case "static":
      return (
        <div className={`static ${block.tone ?? "plain"}`} dir={dir}>
          <LText text={block.text} langs={langs} sep={"\n"} />
        </div>
      );
    case "richtext": {
      const v = (data[block.id] as string) ?? "";
      return (
        <div className="richtext" dir={dir}>
          {block.label && <div className="richtext-label"><LText text={block.label} langs={langs} /></div>}
          {readOnly ? (
            <div className="richtext-body">{v}</div>
          ) : (
            <textarea
              className="input richtext-input"
              value={v}
              rows={Math.max(block.minLines ?? 3, v.split("\n").length + 1)}
              onChange={(e) => set(e.target.value)}
            />
          )}
        </div>
      );
    }
    case "fields":
      return <FieldsView block={block} value={(data[block.id] as FieldsValue) ?? {}} onChange={set} scope={scope} {...common} />;
    case "table":
      return <TableView block={block} value={data[block.id] as TableValue | undefined} onChange={set} {...common} />;
    case "checklist":
      return <ChecklistView block={block} value={(data[block.id] as ChecklistValue) ?? {}} onChange={set} {...common} />;
    case "matrix":
      return (
        <MatrixView
          block={block}
          value={(data[block.id] as MatrixValue) ?? { columns: [], cells: {} }}
          onChange={set}
          {...common}
        />
      );
    case "section":
      return (
        <section className="doc-section" dir={dir}>
          {block.title && <div className="doc-section-title"><LText text={block.title} langs={langs} /></div>}
          <div className="doc-section-body">
            {block.blocks.map((b) => (
              <BlockView key={b.id} block={b} data={data} setBlock={setBlock} readOnly={readOnly} langs={langs} scope={scope} />
            ))}
          </div>
        </section>
      );
  }
}

// ------------------------------------------------------------------ fields

function FieldsView({ block, value, onChange, readOnly, langs, scope }: BlockProps<FieldsBlockT, FieldsValue> & { scope?: Record<string, unknown> }) {
  const computed = computeRow(block.fields, value, scope);
  return (
    <div className="fields" dir={block.dir} style={{ gridTemplateColumns: `repeat(${block.columns}, minmax(0, 1fr))` }}>
      {block.title && <div className="fields-title" style={{ gridColumn: "1 / -1" }}><LText text={block.title} langs={langs} /></div>}
      {block.fields.map((f) => (
        <div key={f.key} className={`field field-${f.type}`} style={f.type === "multiChoice" || f.type === "longtext" ? { gridColumn: "1 / -1" } : undefined}>
          <label className="field-label"><LText text={f.label} langs={langs} /> :</label>
          {f.type === "calculated" ? (
            <CalcCell value={computed[f.key]} field={f} />
          ) : (
            <FieldInput field={f} value={value[f.key]} readOnly={readOnly} langs={langs} onChange={(v) => onChange({ ...value, [f.key]: v })} />
          )}
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ calculated cell

const TONES: Record<string, string> = {
  red: "tone-red", orange: "tone-orange", yellow: "tone-yellow", green: "tone-green", blue: "tone-blue", grey: "tone-grey",
};

function CalcCell({ value, field }: { value: ReturnType<typeof computeRow>[string] | undefined; field: TableBlockT["columns"][number] | FieldsBlockT["fields"][number] }) {
  if (!value) return <span className="calc" />;
  if (value.error) return <span className="calc calc-error" title={value.error}>#ERR</span>;
  const tone = field.styles?.find((s) => s.equals === value.value)?.tone;
  return (
    <span
      className={`calc ${tone ? TONES[tone] : ""} ${value.typed ? "calc-typed" : ""}`}
      title={value.typed ? "Valeur saisie dans la source (conservée telle quelle)" : field.sourceFormula ? `Formule source : ${field.sourceFormula}` : undefined}
    >
      {formatValue(field, value.value)}
    </span>
  );
}

// ------------------------------------------------------------------ table / register

function TableView({ block, value, onChange, readOnly, langs }: BlockProps<TableBlockT, TableValue | undefined>) {
  const cols = block.columns.filter((c) => !c.hidden);
  const rows: Row[] = block.readOnly
    ? (block.templateRows ?? []).map((r, i) => ({ id: `t${i}`, cells: r as Record<string, CellValue> }))
    : (value?.rows ?? []);
  const ro = readOnly || Boolean(block.readOnly);
  const canEditRows = !ro && !block.fixedRows;

  const setRows = (next: Row[]) => onChange({ rows: next });
  const setCell = (ri: number, key: string, v: CellValue) =>
    setRows(rows.map((r, i) => (i === ri ? { ...r, cells: { ...r.cells, [key]: v } } : r)));
  const insertAt = (i: number) => setRows([...rows.slice(0, i), emptyRow(block.columns), ...rows.slice(i)]);
  const remove = (i: number) => setRows(rows.filter((_, j) => j !== i));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
  };

  // Merged cells (e.g. "Activité" spanning its danger rows) in read-only / print view.
  const spans = new Map<string, number>();
  if (ro) {
    for (const c of cols.filter((c) => c.mergeDown)) {
      let start = 0;
      for (let i = 1; i <= rows.length; i++) {
        const v = rows[i]?.cells[c.key];
        if (i === rows.length || (v !== null && v !== undefined && v !== "")) {
          spans.set(`${start}:${c.key}`, i - start);
          for (let k = start + 1; k < i; k++) spans.set(`${k}:${c.key}`, 0);
          start = i;
        }
      }
    }
  }

  const computed = rows.map((r) => computeRow(block.columns, r.cells));

  return (
    <div className="table-block" dir={block.dir}>
      {block.title && <div className="table-title"><LText text={block.title} langs={langs} /></div>}
      <div className="table-scroll">
        <table className="doc-table">
          <thead>
            {block.headerGroups && (
              <tr>
                {block.headerGroups.map((g, i) => (
                  <th key={i} colSpan={g.span} className="group-header"><LText text={g.label} langs={langs} /></th>
                ))}
                {canEditRows && <th className="row-actions-h no-print" />}
              </tr>
            )}
            <tr>
              {cols.map((c) => (
                <th key={c.key} style={{ minWidth: c.width }} title={c.sourceFormula ? `Formule source : ${c.sourceFormula}` : undefined}>
                  <LText text={c.label} langs={langs} />
                  {c.type === "calculated" && <span className="calc-mark no-print" aria-label="calculé"> ƒ</span>}
                </th>
              ))}
              {canEditRows && <th className="row-actions-h no-print" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={r.id}>
                {cols.map((c) => {
                  const span = spans.get(`${ri}:${c.key}`);
                  if (span === 0) return null;
                  return (
                    <td key={c.key} rowSpan={span && span > 1 ? span : undefined} className={`cell-${c.type}`}>
                      {c.type === "calculated" ? (
                        <CalcCell value={computed[ri][c.key]} field={c} />
                      ) : (
                        <FieldInput field={c} value={r.cells[c.key]} readOnly={ro} inCell langs={langs} onChange={(v) => setCell(ri, c.key, v)} />
                      )}
                    </td>
                  );
                })}
                {canEditRows && (
                  <td className="row-actions no-print">
                    <button type="button" title="Monter" onClick={() => move(ri, -1)}>↑</button>
                    <button type="button" title="Descendre" onClick={() => move(ri, 1)}>↓</button>
                    <button type="button" title="Insérer une ligne en dessous" onClick={() => insertAt(ri + 1)}>＋</button>
                    <button type="button" title="Supprimer la ligne" onClick={() => remove(ri)}>✕</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canEditRows && (
        <button type="button" className="btn btn-small no-print" onClick={() => insertAt(rows.length)}>
          + Ajouter une ligne
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ checklist

function ChecklistView({ block, value, onChange, readOnly, langs }: BlockProps<ChecklistBlockT, ChecklistValue>) {
  const rate = checklistRate(block, value);
  const set = (id: string, patch: { mark?: string | null; obs?: string }) =>
    onChange({ ...value, [id]: { ...value[id], ...patch } });
  return (
    <div className="table-block" dir={block.dir}>
      {block.title && <div className="table-title"><LText text={block.title} langs={langs} /></div>}
      <table className="doc-table">
        <thead>
          <tr>
            <th><LText text={block.domainLabel} langs={langs} /></th>
            <th><LText text={block.itemLabel} langs={langs} /></th>
            {block.options.map((o) => <th key={o.value}><LText text={o.label} langs={langs} /></th>)}
            {block.observations && <th>Observations</th>}
          </tr>
        </thead>
        <tbody>
          {block.groups.map((g) =>
            g.items.map((it, i) => (
              <tr key={it.id}>
                {i === 0 && <td rowSpan={g.items.length} className="domain"><LText text={g.label} langs={langs} /></td>}
                <td><LText text={it.text} langs={langs} /></td>
                {block.options.map((o) => {
                  const on = value[it.id]?.mark === o.value;
                  return (
                    <td key={o.value} className="mark">
                      {readOnly ? (on ? "X" : "") : (
                        <input
                          type="radio"
                          name={`${block.id}-${it.id}`}
                          aria-label={plain(o.label)}
                          checked={on}
                          onChange={() => set(it.id, { mark: o.value })}
                          onClick={() => on && set(it.id, { mark: null })}
                        />
                      )}
                    </td>
                  );
                })}
                {block.observations && (
                  <td>
                    {readOnly ? (value[it.id]?.obs ?? "") : (
                      <input className="cell-input" value={value[it.id]?.obs ?? ""} onChange={(e) => set(it.id, { obs: e.target.value })} />
                    )}
                  </td>
                )}
              </tr>
            )),
          )}
          {block.rate && (
            <tr className="rate-row">
              <td colSpan={2 + block.options.length + (block.observations ? 1 : 0)}>
                <LText text={block.rate.label} langs={langs} /> :{" "}
                <strong>{rate?.value === null || !rate ? "—" : formatValue({ key: "r", label: "", type: "calculated", format: block.rate.format }, rate.value)}</strong>
                {rate && rate.denominator > 0 && <span className="muted"> ({rate.numerator}/{rate.denominator})</span>}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------------ matrix / grid

function MatrixView({ block, value, onChange, readOnly, langs }: BlockProps<MatrixBlockT, MatrixValue>) {
  const cols = matrixColumns(block, value);
  const sub = block.cell ?? [{ key: "value", label: "", type: "text" as const }];
  const setCell = (rowId: string, colId: string, key: string, v: CellValue) =>
    onChange({
      ...value,
      cells: { ...value.cells, [rowId]: { ...value.cells[rowId], [colId]: { ...value.cells[rowId]?.[colId], [key]: v } } },
    });
  const addColumn = () => {
    const label = window.prompt(plain(block.newColumnLabel) || "Libellé de la colonne");
    if (label) onChange({ ...value, columns: [...value.columns, { id: newRowId(), label }] });
  };
  const removeColumn = (id: string) => onChange({ ...value, columns: value.columns.filter((c) => c.id !== id) });

  return (
    <div className="table-block" dir={block.dir}>
      {block.title && <div className="table-title"><LText text={block.title} langs={langs} /></div>}
      <div className="table-scroll">
        <table className="doc-table matrix">
          <thead>
            <tr>
              <th rowSpan={sub.length > 1 ? 2 : 1}><LText text={block.cornerLabel} langs={langs} /></th>
              {cols.map((c) => (
                <th key={c.id} colSpan={sub.length}>
                  <LText text={c.label} langs={langs} />
                  {!readOnly && block.instanceColumns && value.columns.some((x) => x.id === c.id) && (
                    <button type="button" className="link no-print" onClick={() => removeColumn(c.id)} title="Retirer la colonne"> ✕</button>
                  )}
                </th>
              ))}
            </tr>
            {sub.length > 1 && (
              <tr>{cols.map((c) => sub.map((s) => <th key={`${c.id}-${s.key}`}><LText text={s.label} langs={langs} /></th>))}</tr>
            )}
          </thead>
          <tbody>
            {block.rows.map((r) => (
              <tr key={r.id}>
                <th scope="row"><LText text={r.label} langs={langs} /></th>
                {cols.map((c) =>
                  sub.map((s) => (
                    <td key={`${c.id}-${s.key}`}>
                      <FieldInput
                        field={r.type ? { ...s, type: r.type } : s}
                        value={value.cells[r.id]?.[c.id]?.[s.key]}
                        readOnly={readOnly}
                        inCell
                        langs={langs}
                        onChange={(v) => setCell(r.id, c.id, s.key, v)}
                      />
                    </td>
                  )),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!readOnly && block.instanceColumns && (
        <button type="button" className="btn btn-small no-print" onClick={addColumn}>
          + {plain(block.newColumnLabel) || "Ajouter une colonne"}
        </button>
      )}
    </div>
  );
}

