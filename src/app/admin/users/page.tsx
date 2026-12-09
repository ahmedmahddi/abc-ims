import Link from "next/link";
import { asc } from "drizzle-orm";
import { db } from "@/db/client";
import { listClients } from "@/db/repo";
import { users } from "@/db/tables";
import { requireConsultant } from "@/lib/session";
import { UserMenu } from "@/components/UserMenu";
import { AddUserForm } from "./AddUserForm";
import { toggleUserAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const me = await requireConsultant();
  const clients = listClients(db());
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const all = db().select().from(users).orderBy(asc(users.name)).all();
  return (
    <main className="shell">
      <header className="topbar">
        <Link href="/" className="brand">Documents QSE</Link>
        <span className="crumb">/ Utilisateurs</span>
        <UserMenu user={me} />
      </header>
      <div className="content">
        <h1>Utilisateurs</h1>
        <table className="list">
          <thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th><th>Client</th><th>État</th><th /></tr></thead>
          <tbody>
            {all.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{u.role === "consultant" ? "Consultant" : "Client"}</td>
                <td>{u.clientId ? clientName.get(u.clientId) : "Tous"}</td>
                <td>{u.disabled ? <span className="badge badge-warn">désactivé</span> : "actif"}</td>
                <td>
                  {u.id !== me.id && (
                    <form action={toggleUserAction}>
                      <input type="hidden" name="userId" value={u.id} />
                      <button className="btn btn-small">{u.disabled ? "Réactiver" : "Désactiver"}</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2>Ajouter un compte</h2>
        <AddUserForm clients={clients.map((c) => ({ id: c.id, name: c.name }))} />
      </div>
    </main>
  );
}
