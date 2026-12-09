"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import type { TemplateDefinition } from "@/core/schema";
import { documentScope, type InstanceData } from "@/core/instance";
import { BlockView } from "./Blocks";
import { Cartouche, type DocMeta } from "./Cartouche";
import { LText } from "./LText";

type Props = {
  def: TemplateDefinition;
  meta: DocMeta;
  documentId: string;
  initial: { data: InstanceData; title: string; documentDate: string | null; revision: number };
};

/** Instance editor: tabs of a template rendered as a page, saved as one document. */
export function DocumentEditor({ def, meta, documentId, initial }: Props) {
  const [data, setData] = useState(initial.data);
  const [title, setTitle] = useState(initial.title);
  const [documentDate, setDocumentDate] = useState(initial.documentDate ?? "");
  const [revision, setRevision] = useState(initial.revision);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [tab, setTab] = useState(def.tabs[0].id);
  const [pending, startTransition] = useTransition();

  const setBlock = useCallback((id: string, v: unknown) => {
    setData((d) => ({ ...d, [id]: v }));
    setDirty(true);
  }, []);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = () =>
    startTransition(async () => {
      try {
        const res = await fetch(`/api/documents/${documentId}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ data, title, documentDate: documentDate || null, expectedRevision: revision }),
        });
        const r = await res.json();
        if (res.ok) {
          setRevision(r.revision);
          setDirty(false);
          setStatus({ kind: "ok", text: `Enregistré (révision ${r.revision}) à ${new Date(r.updatedAt).toLocaleTimeString("fr-FR")}` });
        } else {
          setStatus({
            kind: "error",
            text:
              res.status === 409
                ? "Quelqu'un a enregistré ce document entre-temps. Copiez vos modifications, rechargez la page, puis réessayez."
                : `Échec de l'enregistrement : ${r.error ?? res.status}`,
          });
        }
      } catch {
        setStatus({ kind: "error", text: "Serveur injoignable : vos modifications ne sont pas enregistrées." });
      }
    });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const scope = documentScope(def, data);
  const current = def.tabs.find((t) => t.id === tab) ?? def.tabs[0];
  const dir = current.dir ?? def.page.dir;
  const orientation = current.orientation ?? def.page.orientation;

  return (
    <div className="editor">
      <div className="editor-bar">
        <input className="input title-input" value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} aria-label="Titre du document" />
        <label className="inline-label">
          Date du document
          <input className="input" value={documentDate} placeholder="jj/mm/aaaa" onChange={(e) => { setDocumentDate(e.target.value); setDirty(true); }} />
        </label>
        <button type="button" className="btn btn-primary" onClick={save} disabled={pending}>
          {pending ? "Enregistrement…" : dirty ? "Enregistrer" : "Enregistré"}
        </button>
        <a className="btn" href={`/d/${documentId}/print`} target="_blank" rel="noreferrer">Imprimer / PDF</a>
        {status && <span className={`status status-${status.kind}`} role="status">{status.text}</span>}
      </div>

      {def.tabs.length > 1 && (
        <nav className="tabs" role="tablist">
          {def.tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={t.id === current.id} className={`tab ${t.id === current.id ? "active" : ""}`} onClick={() => setTab(t.id)}>
              <LText text={t.name} langs={def.languages} />
            </button>
          ))}
        </nav>
      )}

      <div className={`page page-${orientation}`} dir={dir}>
        <Cartouche def={def} meta={meta} tabName={def.tabs.length > 1 ? <LText text={current.name} langs={def.languages} /> : undefined} />
        {current.blocks.map((b) => (
          <BlockView key={b.id} block={b} data={data} setBlock={setBlock} readOnly={false} langs={def.languages} scope={scope} />
        ))}
      </div>
    </div>
  );
}
