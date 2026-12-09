import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { getDocument } from "@/db/repo";
import { clients } from "@/db/tables";
import { PrintView } from "@/components/PrintView";

export const dynamic = "force-dynamic";

export default async function PrintPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const doc = getDocument(db(), id);
  if (!doc) notFound();
  const client = db().select().from(clients).where(eq(clients.id, doc.clientId)).get()!;
  const t = doc.template;
  return (
    <PrintView
      def={t.definition}
      meta={{ clientName: client.name, code: t.code, version: t.version, templateDate: t.documentDate }}
      data={doc.data}
      title={doc.title}
    />
  );
}
