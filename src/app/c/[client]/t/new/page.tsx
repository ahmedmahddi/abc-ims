import Link from "next/link";
import { db } from "@/db/client";
import { getTemplate, listFolders } from "@/db/repo";
import { clients } from "@/db/tables";
import { eq } from "drizzle-orm";
import { requireClient, requireConsultant } from "@/lib/session";
import { UserMenu } from "@/components/UserMenu";
import { TemplateEditor } from "@/components/TemplateEditor";
import { folderChoices } from "@/lib/folders";

export const dynamic = "force-dynamic";

/** Smallest valid template, as a starting point. */
const SKELETON = {
  schemaVersion: 1,
  kind: "form",
  languages: ["fr"],
  page: { orientation: "portrait", dir: "ltr" },
  cartouche: { title: "TITRE DU DOCUMENT" },
  tabs: [
    {
      id: "main",
      name: "Formulaire",
      blocks: [
        { id: "entete", kind: "fields", columns: 2, fields: [
          { key: "date", label: "Date", type: "date" },
          { key: "responsable", label: "Responsable", type: "text" },
        ] },
        { id: "lignes", kind: "table", initialRows: 5, columns: [
          { key: "designation", label: "Désignation", type: "text" },
          { key: "observation", label: "Observation", type: "longtext" },
        ] },
      ],
    },
  ],
};

export default async function NewTemplatePage(props: { params: Promise<{ client: string }>; searchParams: Promise<{ from?: string }> }) {
  const { client: slug } = await props.params;
  const { from } = await props.searchParams;
  await requireConsultant();
  const { user, client } = await requireClient(slug);
  const folders = listFolders(db(), client.id);
  const src = from ? getTemplate(db(), from) : undefined;
  const srcClient = src ? db().select().from(clients).where(eq(clients.id, src.clientId)).get() : undefined;
  const sameClient = src?.clientId === client.id;
  const initial = src
    ? {
        code: sameClient ? "" : src.code,
        title: src.title,
        version: "00",
        documentDate: "",
        folderId: sameClient ? (src.folderId ?? "") : "",
        text: JSON.stringify(src.definition, null, 2),
      }
    : { code: "", title: "", version: "00", documentDate: "", folderId: "", text: JSON.stringify(SKELETON, null, 2) };

  return (
    <main className="shell">
      <header className="topbar">
        <Link href="/" className="brand">Documents QSE</Link>
        <span className="crumb">/ <Link href={`/c/${slug}`}>{client.name}</Link> / nouveau modèle</span>
        <UserMenu user={user} />
      </header>
      <div className="content content-wide">
        <h1>Nouveau modèle pour {client.name}</h1>
        <p className="muted">
          {src
            ? `Copie de ${src.code} v${src.version}${srcClient && !sameClient ? ` (${srcClient.name})` : ""}. La copie est indépendante : modifier l'une ne change pas l'autre.`
            : "Partez de cet exemple, ou copiez un modèle existant depuis sa page."}
        </p>
        <TemplateEditor
          mode="new"
          slug={slug}
          clientName={client.name}
          initial={initial}
          folders={folderChoices(folders)}
          backHref={`/c/${slug}`}
        />
      </div>
    </main>
  );
}
