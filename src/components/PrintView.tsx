"use client";

import type { TemplateDefinition } from "@/core/schema";
import { documentScope, type InstanceData } from "@/core/instance";
import { BlockView } from "./Blocks";
import { Cartouche, type DocMeta } from "./Cartouche";
import { LText } from "./LText";

const noop = () => {};

/**
 * Print / PDF output. One sheet per tab, in the source orientation; the
 * cartouche repeats at the top of every printed page (table header group) and
 * the footer prints "Page X sur Y".
 */
export function PrintView({ def, meta, data, title, toolbar = true }: { def: TemplateDefinition; meta: DocMeta; data: InstanceData; title: string; toolbar?: boolean }) {
  const scope = documentScope(def, data);
  return (
    <div className="print-root">
      {toolbar && <div className="print-toolbar no-print">
        <span>{title}</span>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>Imprimer / Enregistrer en PDF</button>
      </div>}
      {def.tabs.map((t) => {
        const orientation = t.orientation ?? def.page.orientation;
        return (
          <section key={t.id} className={`print-sheet sheet-${orientation}`} dir={t.dir ?? def.page.dir}>
            <table className="print-frame">
              <thead>
                <tr>
                  <td>
                    <Cartouche def={def} meta={meta} tabName={def.tabs.length > 1 ? <LText text={t.name} langs={def.languages} /> : undefined} />
                  </td>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    {t.blocks.map((b) => (
                      <BlockView key={b.id} block={b} data={data} setBlock={noop} readOnly langs={def.languages} scope={scope} />
                    ))}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}
