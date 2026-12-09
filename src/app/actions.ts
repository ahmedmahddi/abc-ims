"use server";

import { redirect } from "next/navigation";
import { db } from "@/db/client";
import { createDocument, duplicateDocument } from "@/db/repo";

export async function newDocumentAction(formData: FormData) {
  const templateId = String(formData.get("templateId"));
  const doc = createDocument(db(), { templateId });
  redirect(`/d/${doc.id}`);
}

export async function duplicateDocumentAction(formData: FormData) {
  const id = String(formData.get("documentId"));
  const clearRows = formData.get("clearRows") === "on";
  const doc = duplicateDocument(db(), id, { clearRows });
  redirect(`/d/${doc.id}`);
}
