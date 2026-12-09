import Link from "next/link";
import type { PublicUser } from "@/db/auth";
import { logoutAction } from "@/app/login/actions";

export function UserMenu({ user }: { user: PublicUser }) {
  return (
    <div className="user-menu">
      {user.role === "consultant" && <Link href="/admin/users">Utilisateurs</Link>}
      <span className="muted">{user.name}</span>
      <form action={logoutAction}>
        <button className="btn btn-small">Se déconnecter</button>
      </form>
    </div>
  );
}
