import Link from "next/link";
import { db } from "@/db/client";
import { listFolders, searchLibrary } from "@/db/repo";
import { requireClient } from "@/lib/session";
import { UserMenu } from "@/components/UserMenu";
import { newDocumentAction } from "@/app/actions";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  form: "Formulaire", register: "Registre", matrix: "Matrice", procedure: "Procédure / processus", planner: "Planning", report: "Rapport",
};

export default async function Library(props: { params: Promise<{ client: string }>; searchParams: Promise<{ q?: string; folder?: string }> }) {
  const { client: slug } = await props.params;
  const { q = "", folder } = await props.searchParams;
  const { user, client } = await requireClient(slug);

  const folders = listFolders(db(), client.id);
  const children = (pid: string | null) => folders.filter((f) => f.parentId === pid);
  const descendants = (id: string): string[] => [id, ...children(id).flatMap((c) => descendants(c.id))];
  const inFolder = folder ? new Set(descendants(folder)) : null;

  const entries = searchLibrary(db(), client.id, q).filter((e) => !inFolder || (e.folderId && inFolder.has(e.folderId)));
  const templates = entries.filter((e) => e.kind === "template");
  const documents = entries.filter((e) => e.kind === "document");
  const href = (f?: string) => `/c/${slug}?${new URLSearchParams({ ...(q ? { q } : {}), ...(f ? { folder: f } : {}) })}`;

  const Tree = ({ pid, depth }: { pid: string | null; depth: number }) => (
    <ul className="tree">
      {children(pid).map((f) => (
        <li key={f.id}>
          <Link href={href(f.id)} className={f.id === folder ? "active" : ""} style={{ paddingLeft: `${depth * 0.9 + 0.5}rem` }}>
            📁 {f.name}
          </Link>
          <Tree pid={f.id} depth={depth + 1} />
        </li>
      ))}
    </ul>
  );

  return (
    <main className="shell">
      <header className="topbar">
        <Link href="/" className="brand">Documents QSE</Link>
        <span className="crumb">/ {client.name}</span>
        <form className="search" action={`/c/${slug}`}>
          {folder && <input type="hidden" name="folder" value={folder} />}
          <input className="input" name="q" defaultValue={q} placeholder="Rechercher par code ou titre…" aria-label="Rechercher" />
        </form>
        <UserMenu user={user} />
      </header>
      <div className="library">
        <aside className="sidebar">
          <Link href={href()} className={!folder ? "active" : ""}>Tous les documents</Link>
          <Tree pid={null} depth={0} />
        </aside>
        <div className="content">
          <h2>Modèles <span className="muted">({templates.length})</span></h2>
          <table className="list">
            <thead><tr><th>Code</th><th>Titre</th><th>Type</th><th>Version</th><th>Date</th><th /></tr></thead>
            <tbody>
              {templates.map((t) => (
                <tr key={t.id}>
                  <td className="code">{t.code}</td>
                  <td><Link href={`/c/${slug}/t/${t.id}`}>{t.title}</Link></td>
                  <td><span className="badge">{KIND_LABEL[t.docKind] ?? t.docKind}</span></td>
                  <td>v{t.version}</td>
                  <td>{t.documentDate}</td>
                  <td>
                    <form action={newDocumentAction}>
                      <input type="hidden" name="templateId" value={t.id} />
                      <button className="btn btn-small">Nouveau</button>
                    </form>
                  </td>
                </tr>
              ))}
              {templates.length === 0 && <tr><td colSpan={6} className="muted">Aucun modèle.</td></tr>}
            </tbody>
          </table>

          <h2>Documents <span className="muted">({documents.length})</span></h2>
          <table className="list">
            <thead><tr><th>Code</th><th>Titre</th><th>Type</th><th>Modèle</th><th>Date du document</th></tr></thead>
            <tbody>
              {documents.map((d) => (
                <tr key={d.id}>
                  <td className="code">{d.code}</td>
                  <td><Link href={`/d/${d.id}`}>{d.title}</Link></td>
                  <td><span className="badge badge-instance">{KIND_LABEL[d.docKind] ?? d.docKind}</span></td>
                  <td>v{d.version}</td>
                  <td>{d.documentDate}</td>
                </tr>
              ))}
              {documents.length === 0 && <tr><td colSpan={5} className="muted">Aucun document.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
