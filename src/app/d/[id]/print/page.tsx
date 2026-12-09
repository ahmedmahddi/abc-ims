import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { getDocument } from "@/db/repo";
import { clients } from "@/db/tables";
import { PrintView } from "@/components/PrintView";
import { requireClientId } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function PrintPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const doc = getDocument(db(), id);
  if (!doc) notFound();
  await requireClientId(doc.clientId);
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
