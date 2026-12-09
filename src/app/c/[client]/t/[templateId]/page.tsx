import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db/client";
import { getTemplate, listDocumentsForTemplateFamily, templateHistory } from "@/db/repo";
import { requireClient } from "@/lib/session";
import { UserMenu } from "@/components/UserMenu";
import { newDocumentAction } from "@/app/actions";
import { emptyInstance } from "@/core/instance";
import { PrintView } from "@/components/PrintView";
import { canEditTemplates } from "@/db/auth";
import { listClients } from "@/db/repo";

export const dynamic = "force-dynamic";

export default async function TemplatePage(props: { params: Promise<{ client: string; templateId: string }> }) {
  const { client: slug, templateId } = await props.params;
  const { user, client } = await requireClient(slug);
  const t = getTemplate(db(), templateId);
  if (!t || t.clientId !== client.id) notFound();
  const docs = listDocumentsForTemplateFamily(db(), t.familyId);
  const history = templateHistory(db(), t.familyId);
  const meta = { clientName: client.name, code: t.code, version: t.version, templateDate: t.documentDate };

  return (
    <main className="shell">
      <header className="topbar">
        <Link href="/" className="brand">Documents QSE</Link>
        <span className="crumb">/ <Link href={`/c/${slug}`}>{client.name}</Link> / {t.code}</span>
        <UserMenu user={user} />
      </header>
      <div className="content">
        <h1>{t.code} — {t.title}</h1>
        <p className="muted">Modèle v{t.version} · {t.documentDate} · {t.status === "current" ? "version en vigueur" : "version remplacée"}</p>
        <div className="actions-row">
          <form action={newDocumentAction}>
            <input type="hidden" name="templateId" value={t.id} />
            <button className="btn btn-primary">Nouveau document à partir de ce modèle</button>
          </form>
          {canEditTemplates(user) && t.status === "current" && (
            <Link className="btn" href={`/c/${slug}/t/${t.id}/edit`}>Modifier le modèle</Link>
          )}
          {canEditTemplates(user) && (
            <span className="muted">
              Copier comme nouveau modèle pour :{" "}
              {listClients(db()).map((c, i) => (
                <span key={c.id}>{i > 0 && " · "}<Link href={`/c/${c.slug}/t/new?from=${t.id}`}>{c.name}</Link></span>
              ))}
            </span>
          )}
        </div>

        {t.definition.notes && (
          <details className="notes" open>
            <summary>Notes du consultant (non imprimées)</summary>
            <ul>{t.definition.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </details>
        )}

        <h2>Documents créés ({docs.length})</h2>
        <table className="list">
          <thead><tr><th>Titre</th><th>Version du modèle</th><th>Date du document</th><th>Modifié</th></tr></thead>
          <tbody>
            {docs.map(({ doc, version }) => (
              <tr key={doc.id}>
                <td><Link href={`/d/${doc.id}`}>{doc.title}</Link></td>
                <td>v{version}</td>
                <td>{doc.documentDate}</td>
                <td>{new Date(doc.updatedAt).toLocaleString("fr-FR")}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {history.length > 1 && (
          <>
            <h2>Versions du modèle</h2>
            <ul>
              {history.map((h) => (
                <li key={h.id}>
                  {h.id === t.id ? <strong>v{h.version}</strong> : <Link href={`/c/${slug}/t/${h.id}`}>v{h.version}</Link>}
                  {" "}· {h.documentDate} · {h.status === "current" ? "en vigueur" : "remplacée"} · publiée le {new Date(h.createdAt).toLocaleDateString("fr-FR")}
                </li>
              ))}
            </ul>
          </>
        )}

        <h2>Aperçu du modèle vierge</h2>
        <div className="preview">
          <PrintView def={t.definition} meta={meta} data={emptyInstance(t.definition)} title={`${t.code} (vierge)`} toolbar={false} />
        </div>
      </div>
    </main>
  );
}
