import Link from "next/link";
import { db } from "@/db/client";
import { listFolders, searchLibrary } from "@/db/repo";
import { requireClient } from "@/lib/session";
import { UserMenu } from "@/components/UserMenu";
import { newDocumentAction } from "@/app/actions";
import { ALLOWED_EXTENSIONS, listReferenceFiles } from "@/db/files";
import { searchKey } from "@/core/instance";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  form: "Formulaire", register: "Registre", matrix: "Matrice", procedure: "Procédure / processus", planner: "Planning", report: "Rapport",
};

export default async function Library(props: { params: Promise<{ client: string }>; searchParams: Promise<{ q?: string; folder?: string; fileError?: string }> }) {
  const { client: slug } = await props.params;
  const { q = "", folder, fileError } = await props.searchParams;
  const { user, client } = await requireClient(slug);

  const folders = listFolders(db(), client.id);
  const children = (pid: string | null) => folders.filter((f) => f.parentId === pid);
  const descendants = (id: string): string[] => [id, ...children(id).flatMap((c) => descendants(c.id))];
  const inFolder = folder ? new Set(descendants(folder)) : null;

  const entries = searchLibrary(db(), client.id, q).filter((e) => !inFolder || (e.folderId && inFolder.has(e.folderId)));
  const templates = entries.filter((e) => e.kind === "template");
  const documents = entries.filter((e) => e.kind === "document");
  const fq = searchKey(q.trim());
  const files = listReferenceFiles(db(), client.id).filter(
    (f) => (!inFolder || (f.folderId && inFolder.has(f.folderId))) && (!fq || searchKey(`${f.title} ${f.originalName}`).includes(fq)),
  );
  const folderName = new Map(folders.map((f) => [f.id, f.name]));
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
          <h2>
            Modèles <span className="muted">({templates.length})</span>
            {user.role === "consultant" && <Link className="btn btn-small h-action" href={`/c/${slug}/t/new`}>Nouveau modèle</Link>}
          </h2>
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
          <h2 id="files">Fichiers de référence <span className="muted">({files.length})</span></h2>
          {fileError && <p className="error" role="alert">{fileError}</p>}
          <table className="list">
            <thead><tr><th>Titre</th><th>Fichier</th><th>Dossier</th><th>Taille</th><th>Ajouté</th><th /></tr></thead>
            <tbody>
              {files.map((f) => (
                <tr key={f.id}>
                  <td><a href={`/files/${f.id}`} target="_blank" rel="noopener">{f.title}</a></td>
                  <td className="muted">{f.originalName}</td>
                  <td className="muted">{f.folderId ? folderName.get(f.folderId) : ""}</td>
                  <td>{formatSize(f.size)}</td>
                  <td className="muted">{f.uploadedAt.slice(0, 10).split("-").reverse().join("/")} · {f.uploadedBy}</td>
                  <td className="file-actions">
                    <a className="btn btn-small" href={`/files/${f.id}?download=1`}>Télécharger</a>
                    {user.role === "consultant" && (
                      <form method="post" action={`/api/files/${f.id}/delete`}>
                        <button className="btn btn-small btn-danger" aria-label={`Supprimer ${f.title}`}>Supprimer</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
              {files.length === 0 && <tr><td colSpan={6} className="muted">Aucun fichier.</td></tr>}
            </tbody>
          </table>
          <form className="upload" method="post" action={`/api/clients/${slug}/files`} encType="multipart/form-data">
            {folder && <input type="hidden" name="folderId" value={folder} />}
            <input type="file" name="file" required accept={ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(",")} aria-label="Fichier" />
            <input className="input" name="title" placeholder="Titre (facultatif)" aria-label="Titre du fichier" />
            <button className="btn btn-small">Ajouter un fichier{folder ? ` dans ${folderName.get(folder) ?? "ce dossier"}` : ""}</button>
            <span className="muted">PDF, images, Word, Excel… 25 Mo max.</span>
          </form>
        </div>
      </div>
    </main>
  );
}

function formatSize(n: number) {
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} Ko`;
  return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;
}
