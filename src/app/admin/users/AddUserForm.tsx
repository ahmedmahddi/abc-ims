"use client";

import { useActionState, useState } from "react";
import { addUserAction, type UserFormState } from "./actions";

export function AddUserForm({ clients }: { clients: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<UserFormState, FormData>(addUserAction, {});
  const [role, setRole] = useState("client");
  return (
    <form action={action} className="form-grid">
      <label>Nom<input className="input" name="name" required /></label>
      <label>Adresse e-mail<input className="input" type="email" name="email" required /></label>
      <label>Mot de passe initial<input className="input" type="password" name="password" minLength={10} required autoComplete="new-password" /></label>
      <label>
        Rôle
        <select className="input" name="role" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="client">Client (son espace uniquement)</option>
          <option value="consultant">Consultant (tous les clients, modèles)</option>
        </select>
      </label>
      {role === "client" && (
        <label>
          Client
          <select className="input" name="clientId" required>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <button className="btn btn-primary" disabled={pending}>Créer le compte</button>
      {state.error && <p className="status status-error" role="alert">{state.error}</p>}
      {state.ok && <p className="status status-ok" role="status">{state.ok}</p>}
    </form>
  );
}
