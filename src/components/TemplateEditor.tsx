"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { checkTemplateText, type Problem } from "@/core/check";
import type { TemplateDefinition } from "@/core/schema";
import { documentScope, emptyInstance, type InstanceData } from "@/core/instance";
import { BlockView } from "./Blocks";
import { Cartouche, type DocMeta } from "./Cartouche";
import { LText } from "./LText";
import { PrintView } from "./PrintView";

type Meta = { code: string; title: string; version: string; documentDate: string; folderId: string };

type Props = {
  mode: "version" | "new";
  slug: string;
  clientName: string;
  /** Template being revised (mode "version"). */
  baseId?: string;
  currentVersion?: string;
  initial: Meta & { text: string };
  folders: { id: string; label: string }[];
  /** Where "Annuler" goes. */
  backHref: string;
};

/** Consultant screen: edit a template's JSON, see problems and a live preview, publish. */
export function TemplateEditor({ mode, slug, clientName, baseId, currentVersion, initial, folders, backHref }: Props) {
  const [meta, setMeta] = useState<Meta>(initial);
  const [text, setText] = useState(initial.text);
  const [view, setView] = useState<"fill" | "print">("fill");
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string; problems?: Problem[] } | null>(null);
  const [pending, startTransition] = useTransition();
  const deferred = useDeferredValue(text);
  const checked = useMemo(() => checkTemplateText(deferred), [deferred]);
  const lastGood = useRef<TemplateDefinition | null>(null);
  if (checked.ok) lastGood.current = checked.definition;
  const def = checked.ok ? checked.definition : lastGood.current;

  const dirty = text !== initial.text || (Object.keys(meta) as (keyof Meta)[]).some((k) => meta[k] !== initial[k]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty && !pending) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, pending]);

  const set = (k: keyof Meta) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setMeta((m) => ({ ...m, [k]: e.target.value }));

  const format = () => {
    if (checked.ok) setText(JSON.stringify(JSON.parse(text), null, 2));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Tab" || e.shiftKey) return;
    e.preventDefault();
    const el = e.currentTarget;
    const { selectionStart: s, selectionEnd: t } = el;
    const next = text.slice(0, s) + "  " + text.slice(t);
    setText(next);
    requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
  };

  const publish = () => {
    const label = mode === "version" ? `la version ${meta.version} de ${meta.code}` : `le modèle ${meta.code}`;
    const consequence =
      mode === "version"
        ? "\nLes nouveaux documents utiliseront cette version. Les documents déjà créés gardent la leur."
        : "";
    if (!window.confirm(`Publier ${label} ?${consequence}`)) return;
    startTransition(async () => {
      try {
        const res = await fetch(`/api/clients/${slug}/templates`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            mode === "version"
              ? { mode, baseId, title: meta.title, version: meta.version, documentDate: meta.documentDate || null, definitionText: text }
              : { mode, code: meta.code, folderId: meta.folderId || null, title: meta.title, version: meta.version, documentDate: meta.documentDate || null, definitionText: text },
          ),
        });
        const r = await res.json();
        if (res.ok) {
          setStatus({ kind: "ok", text: "Publié." });
          window.location.assign(`/c/${slug}/t/${r.id}`);
        } else {
          setStatus({ kind: "error", text: r.error ?? `Erreur ${res.status}`, problems: r.problems });
        }
      } catch {
        setStatus({ kind: "error", text: "Serveur injoignable : rien n'a été publié." });
      }
    });
  };

  const docMeta: DocMeta = { clientName, code: meta.code || "CODE", version: meta.version, templateDate: meta.documentDate || null };

  return (
    <div className="template-editor">
      <div className="te-meta">
        {mode === "new" ? (
          <label>Code<input className="input" value={meta.code} onChange={set("code")} placeholder="ID-QSE-001" /></label>
        ) : (
          <label>Code<input className="input" value={meta.code} disabled /></label>
        )}
        <label className="te-title">Titre<input className="input" value={meta.title} onChange={set("title")} /></label>
        <label>
          Version{currentVersion && <span className="muted"> (en vigueur : {currentVersion})</span>}
          <input className="input" value={meta.version} onChange={set("version")} placeholder="00" />
        </label>
        <label>Date du modèle<input className="input" value={meta.documentDate} onChange={set("documentDate")} placeholder="jj/mm/aaaa" /></label>
        {mode === "new" && (
          <label>
            Dossier
            <select className="input" value={meta.folderId} onChange={set("folderId")}>
              <option value="">(racine)</option>
              {folders.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
          </label>
        )}
        <div className="te-actions">
          <button type="button" className="btn btn-primary" onClick={publish} disabled={pending || !checked.ok || (mode === "version" && !dirty)}>
            {pending ? "Publication…" : mode === "version" ? "Publier la nouvelle version" : "Créer le modèle"}
          </button>
          <a className="btn" href={backHref}>Annuler</a>
        </div>
      </div>
      {status && (
        <div className={`status status-${status.kind}`} role="status">
          {status.text}
          {status.problems && <ProblemList problems={status.problems} />}
        </div>
      )}

      <div className="te-panes">
        <section className="te-json">
          <div className="te-pane-bar">
            <strong>Définition (JSON)</strong>
            <button type="button" className="btn btn-small" onClick={format} disabled={!checked.ok}>Mettre en forme</button>
          </div>
          <textarea
            className="te-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            spellCheck={false}
            aria-label="Définition du modèle (JSON)"
          />
          <div className={`te-check ${checked.ok ? "te-ok" : "te-bad"}`} role="status" aria-live="polite">
            {checked.ok ? (
              <>
                ✓ Modèle valide{checked.warnings.length > 0 && ` (${checked.warnings.length} remarque${checked.warnings.length > 1 ? "s" : ""})`}
                {checked.warnings.length > 0 && <ProblemList problems={checked.warnings} />}
              </>
            ) : (
              <>
                {checked.problems.length} erreur{checked.problems.length > 1 ? "s" : ""} à corriger avant de publier
                <ProblemList problems={checked.problems} />
              </>
            )}
          </div>
        </section>

        <section className="te-preview">
          <div className="te-pane-bar">
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={view === "fill"} className={`tab ${view === "fill" ? "active" : ""}`} onClick={() => setView("fill")}>Essai de saisie</button>
              <button role="tab" aria-selected={view === "print"} className={`tab ${view === "print" ? "active" : ""}`} onClick={() => setView("print")}>Aperçu imprimé</button>
            </div>
            {!checked.ok && def && <span className="muted">Aperçu de la dernière version valide</span>}
          </div>
          {def ? (
            view === "fill" ? (
              <TrialFill key={JSON.stringify(def)} def={def} meta={docMeta} />
            ) : (
              <div className="preview"><PrintView def={def} meta={docMeta} data={emptyInstance(def)} title={meta.code} toolbar={false} /></div>
            )
          ) : (
            <p className="muted">Corrigez le JSON pour voir l&apos;aperçu.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function ProblemList({ problems }: { problems: Problem[] }) {
  return (
    <ul className="te-problems">
      {problems.slice(0, 30).map((p, i) => (
        <li key={i}><code>{p.path}</code> {p.message}</li>
      ))}
      {problems.length > 30 && <li>… et {problems.length - 30} autres</li>}
    </ul>
  );
}

/** Fill the template as a user would, without saving anything. */
function TrialFill({ def, meta }: { def: TemplateDefinition; meta: DocMeta }) {
  const [data, setData] = useState<InstanceData>(() => emptyInstance(def));
  const [tab, setTab] = useState(def.tabs[0].id);
  const setBlock = useCallback((id: string, v: unknown) => setData((d) => ({ ...d, [id]: v })), []);
  const current = def.tabs.find((t) => t.id === tab) ?? def.tabs[0];
  const scope = documentScope(def, data);
  return (
    <div>
      {def.tabs.length > 1 && (
        <nav className="tabs" role="tablist">
          {def.tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={t.id === current.id} className={`tab ${t.id === current.id ? "active" : ""}`} onClick={() => setTab(t.id)}>
              <LText text={t.name} langs={def.languages} />
            </button>
          ))}
        </nav>
      )}
      <div className={`page page-${current.orientation ?? def.page.orientation}`} dir={current.dir ?? def.page.dir}>
        <Cartouche def={def} meta={meta} tabName={def.tabs.length > 1 ? <LText text={current.name} langs={def.languages} /> : undefined} />
        {current.blocks.map((b) => (
          <BlockView key={b.id} block={b} data={data} setBlock={setBlock} readOnly={false} langs={def.languages} scope={scope} />
        ))}
      </div>
    </div>
  );
}
