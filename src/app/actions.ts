"use server";

import { redirect } from "next/navigation";
import { db } from "@/db/client";
import { notFound } from "next/navigation";
import { createDocument, duplicateDocument, getDocument, getTemplate } from "@/db/repo";
import { requireClientId } from "@/lib/session";

export async function newDocumentAction(formData: FormData) {
  const templateId = String(formData.get("templateId"));
  const t = getTemplate(db(), templateId);
  if (!t) notFound();
  const user = await requireClientId(t.clientId);
  const doc = createDocument(db(), { templateId, savedBy: user.name });
  redirect(`/d/${doc.id}`);
}

export async function duplicateDocumentAction(formData: FormData) {
  const id = String(formData.get("documentId"));
  const clearRows = formData.get("clearRows") === "on";
  const src = getDocument(db(), id);
  if (!src) notFound();
  const user = await requireClientId(src.clientId);
  const doc = duplicateDocument(db(), id, { clearRows, savedBy: user.name });
  redirect(`/d/${doc.id}`);
}
