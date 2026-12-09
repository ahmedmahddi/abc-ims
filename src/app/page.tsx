import Link from "next/link";
import { db } from "@/db/client";
import { listClients, listDocuments, listTemplates } from "@/db/repo";

export const dynamic = "force-dynamic";

export default function Home() {
  const clients = listClients(db());
  return (
    <main className="shell">
      <header className="topbar"><span className="brand">Documents QSE</span></header>
      <div className="content">
        <h1>Choisir un client</h1>
        {clients.length === 0 && <p className="muted">Aucun client. Lancez <code>npm run db:seed</code>.</p>}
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
