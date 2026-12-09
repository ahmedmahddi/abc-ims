"use client";

import type { Column, Field } from "@/core/schema";
import { formatValue, type CellValue } from "@/core/instance";
import { LText } from "./LText";

type Props = {
  field: Field | Column;
  value: CellValue | undefined;
  onChange: (v: CellValue) => void;
  readOnly?: boolean;
  langs?: string[];
  /** Compact rendering inside table cells. */
  inCell?: boolean;
};

/** One editable value. In read-only / print mode it renders like the paper form. */
export function FieldInput({ field, value, onChange, readOnly, langs, inCell }: Props) {
  const v = value ?? null;
  const dir = field.dir;
  const ph = typeof field.placeholder === "string" ? field.placeholder : undefined;

  if (field.type === "choice" || field.type === "multiChoice") {
    const multi = field.type === "multiChoice";
    const selected: string[] = multi ? ((Array.isArray(v) ? v : []) as string[]) : v === null ? [] : [String(v)];
    if (inCell && !readOnly && !multi) {
      return (
        <select className="cell-input" value={(v as string) ?? ""} onChange={(e) => onChange(e.target.value || null)} dir={dir}>
          <option value=""></option>
          {field.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {typeof o.label === "string" ? o.label : Object.values(o.label).join(" / ")}
            </option>
          ))}
        </select>
      );
    }
    if (inCell && readOnly && !multi) return <span>{formatValue(field, v)}</span>;
    return (
      <div className={`choices ${field.inline ? "inline" : ""}`} role={multi ? "group" : "radiogroup"}>
        {field.options?.map((o) => {
          const on = selected.includes(o.value);
          const toggle = () => {
            if (readOnly) return;
            if (multi) onChange(on ? selected.filter((x) => x !== o.value) : [...selected, o.value]);
            else onChange(on ? null : o.value);
          };
          return (
            <label key={o.value} className={`choice ${on ? "on" : ""}`}>
              {readOnly ? (
                <span className="box" aria-hidden>{on ? "☒" : "☐"}</span>
              ) : (
                <input type={multi ? "checkbox" : "radio"} checked={on} onChange={toggle} onClick={!multi && on ? toggle : undefined} />
              )}
              <span><LText text={o.label} langs={langs} /></span>
            </label>
          );
        })}
      </div>
    );
  }

  if (field.type === "checkbox") {
    return readOnly ? (
      <span className="box">{v ? "☒" : "☐"}</span>
    ) : (
      <input type="checkbox" checked={Boolean(v)} onChange={(e) => onChange(e.target.checked)} />
    );
  }

  if (readOnly) {
    const text = formatValue(field, v);
    if (field.type === "signature") return <div className="signature-box">{text}</div>;
    const minHeight = field.type === "longtext" && !inCell ? `${(field.lines ?? 2) * 1.4}em` : undefined;
    return (
      <div className="ro-value" dir={dir} style={{ minHeight }}>
        {text}
      </div>
    );
  }

  const cls = inCell ? "cell-input" : "input";
  switch (field.type) {
    case "longtext":
      return (
        <textarea
          className={cls}
          dir={dir}
          rows={inCell ? 2 : (field.lines ?? 3)}
          value={(v as string) ?? ""}
          placeholder={ph}
          onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        />
      );
    case "number":
      return (
        <input
          className={cls}
          type="number"
          step="any"
          value={v === null ? "" : String(v)}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        />
      );
    case "date":
      return <input className={cls} type="date" value={(v as string) ?? ""} onChange={(e) => onChange(e.target.value || null)} />;
    case "flexDate":
      return <FlexDateInput className={cls} value={(v as string) ?? null} onChange={onChange} placeholder={ph} />;
    case "signature":
      return (
        <input
          className={`${cls} signature-input`}
          dir={dir}
          value={(v as string) ?? ""}
          placeholder="Nom (signature)"
          onChange={(e) => onChange(e.target.value || null)}
        />
      );
    case "numberOrText":
    case "text":
    default:
      return (
        <input
          className={cls}
          dir={dir}
          value={v === null ? "" : String(v)}
          placeholder={ph}
          onChange={(e) => {
            const s = e.target.value;
            if (s === "") return onChange(null);
            if (field.type === "numberOrText") {
              const n = Number(s.replace(",", "."));
              return onChange(s.trim() !== "" && !Number.isNaN(n) && /^-?[\d\s.,]+$/.test(s) ? n : s);
            }
            onChange(s);
          }}
        />
      );
  }
}

/**
 * A date or free text ("Fin 2025", "Septembre 2025"). Text is stored exactly as
 * typed; a picked date is stored ISO and printed dd/mm/yyyy.
 */
function FlexDateInput({
  value,
  onChange,
  className,
  placeholder,
}: {
  value: string | null;
  onChange: (v: CellValue) => void;
  className: string;
  placeholder?: string;
}) {
  const iso = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
  const shown = iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : (value ?? "");
  return (
    <span className="flexdate">
      <input
        className={className}
        value={shown}
        placeholder={placeholder ?? "date ou texte"}
        onChange={(e) => {
          const s = e.target.value;
          const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
          onChange(s === "" ? null : m ? `${m[3]}-${m[2]}-${m[1]}` : s);
        }}
      />
      <input
        type="date"
        className="flexdate-picker"
        aria-label="Choisir une date"
        value={iso}
        onChange={(e) => onChange(e.target.value || null)}
      />
    </span>
  );
}
