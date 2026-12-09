import Link from "next/link";
import { db } from "@/db/client";
import { listClients, listDocuments, listTemplates } from "@/db/repo";
import { canAccessClient } from "@/db/auth";
import { requireUser } from "@/lib/session";
import { UserMenu } from "@/components/UserMenu";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await requireUser();
  const clients = listClients(db()).filter((c) => canAccessClient(user, c.id));
  return (
    <main className="shell">
      <header className="topbar"><span className="brand">Documents QSE</span><UserMenu user={user} /></header>
      <div className="content">
        <h1>Choisir un client</h1>
        {clients.length === 0 && <p className="muted">Aucun client accessible.</p>}
        <div className="cards">
          {clients.map((c) => (
            <Link key={c.id} href={`/c/${c.slug}`} className="card">
              <div className="card-title">{c.name}</div>
              <div className="muted">
                {listTemplates(db(), c.id).length} modèles · {listDocuments(db(), c.id).length} documents
              </div>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
