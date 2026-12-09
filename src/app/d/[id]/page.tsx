import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db/client";
import { getDocument, listRevisions } from "@/db/repo";
import { clients } from "@/db/tables";
import { eq } from "drizzle-orm";
import { duplicateDocumentAction } from "@/app/actions";
import { DocumentEditor } from "@/components/DocumentEditor";
import { requireClientId } from "@/lib/session";
import { UserMenu } from "@/components/UserMenu";

export const dynamic = "force-dynamic";

export default async function DocumentPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const doc = getDocument(db(), id);
  if (!doc) notFound();
  const user = await requireClientId(doc.clientId);
  const client = db().select().from(clients).where(eq(clients.id, doc.clientId)).get()!;
  const t = doc.template;
  const revisions = listRevisions(db(), id);
  const hasTables = JSON.stringify(t.definition).includes('"kind":"table"');

  return (
    <main className="shell">
      <header className="topbar">
        <Link href="/" className="brand">Documents QSE</Link>
        <span className="crumb">
          / <Link href={`/c/${client.slug}`}>{client.name}</Link> / <Link href={`/c/${client.slug}/t/${t.id}`}>{t.code} v{t.version}</Link>
          {t.status === "superseded" && <span className="badge badge-warn">modèle remplacé</span>}
        </span>
        <UserMenu user={user} />
      </header>
      <div className="content">
        <DocumentEditor
          key={doc.id}
          def={t.definition}
          meta={{ clientName: client.name, code: t.code, version: t.version, templateDate: t.documentDate }}
          documentId={doc.id}
          initial={{ data: doc.data, title: doc.title, documentDate: doc.documentDate, revision: doc.revision }}
        />
        <div className="below-editor">
          <form action={duplicateDocumentAction} className="dup-form">
            <input type="hidden" name="documentId" value={doc.id} />
            <button className="btn">Dupliquer</button>
            {hasTables && (
              <label className="inline-label"><input type="checkbox" name="clearRows" /> vider les lignes des tableaux</label>
            )}
          </form>
          <details>
            <summary>Historique des enregistrements ({revisions.length})</summary>
            <ul>
              {revisions.map((r) => (
                <li key={r.revision}>Révision {r.revision} · {new Date(r.savedAt).toLocaleString("fr-FR")} · {r.savedBy}{r.note ? ` · ${r.note}` : ""}</li>
              ))}
            </ul>
          </details>
        </div>
      </div>
    </main>
  );
}
