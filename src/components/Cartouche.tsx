import type { TemplateDefinition } from "@/core/schema";
import { LText } from "./LText";

export type DocMeta = {
  clientName: string;
  code: string;
  version: string;
  /** Date printed in the template's cartouche (as written in the source). */
  templateDate: string | null;
};

/** The header box every controlled document carries: client | title | date / code / version. */
export function Cartouche({ def, meta, tabName }: { def: TemplateDefinition; meta: DocMeta; tabName?: React.ReactNode }) {
  return (
    <table className="cartouche">
      <tbody>
        <tr>
          <td className="cartouche-client">{meta.clientName}</td>
          <td className="cartouche-title">
            <LText text={def.cartouche.title} langs={["fr", ...def.languages]} sep={" – "} />
            {tabName && <div className="cartouche-tab">{tabName}</div>}
          </td>
          <td className="cartouche-meta" dir="ltr">
            {meta.templateDate && <div>DATE : {meta.templateDate}</div>}
            <div>{meta.code}</div>
            <div>VERSION : {meta.version}</div>
            {def.cartouche.extra?.map((x) => <div key={x}>{x}</div>)}
          </td>
        </tr>
      </tbody>
    </table>
  );
}
