import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db/client";
import { getTemplate, listFolders } from "@/db/repo";
import { requireClient, requireConsultant } from "@/lib/session";
import { UserMenu } from "@/components/UserMenu";
import { TemplateEditor } from "@/components/TemplateEditor";
import { folderChoices } from "@/lib/folders";

export const dynamic = "force-dynamic";

export default async function EditTemplatePage(props: { params: Promise<{ client: string; templateId: string }> }) {
  const { client: slug, templateId } = await props.params;
  await requireConsultant();
  const { user, client } = await requireClient(slug);
  const t = getTemplate(db(), templateId);
  if (!t || t.clientId !== client.id) notFound();
  const back = `/c/${slug}/t/${t.id}`;

  return (
    <main className="shell">
      <header className="topbar">
        <Link href="/" className="brand">Documents QSE</Link>
        <span className="crumb">/ <Link href={`/c/${slug}`}>{client.name}</Link> / <Link href={back}>{t.code}</Link> / modifier</span>
        <UserMenu user={user} />
      </header>
      <div className="content content-wide">
        {t.status !== "current" ? (
          <p className="error">Cette version est remplacée. Seule la version en vigueur peut être modifiée. <Link href={back}>Retour</Link></p>
        ) : (
          <>
            <h1>Modifier {t.code}</h1>
            <p className="muted">
              Publier crée une nouvelle version du modèle. Les documents déjà créés gardent la version avec laquelle ils ont été faits.
            </p>
            <TemplateEditor
              mode="version"
              slug={slug}
              clientName={client.name}
              baseId={t.id}
              currentVersion={t.version}
              initial={{ code: t.code, title: t.title, version: t.version, documentDate: t.documentDate ?? "", folderId: t.folderId ?? "", text: JSON.stringify(t.definition, null, 2) }}
              folders={folderChoices(listFolders(db(), client.id))}
              backHref={back}
            />
          </>
        )}
      </div>
    </main>
  );
}
