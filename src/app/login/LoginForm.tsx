"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  return (
    <form action={action} className="login-form">
      <label>
        Adresse e-mail
        <input className="input" type="email" name="email" autoComplete="username" required autoFocus />
      </label>
      <label>
        Mot de passe
        <input className="input" type="password" name="password" autoComplete="current-password" required />
      </label>
      {state.error && <p className="status status-error" role="alert">{state.error}</p>}
      <button className="btn btn-primary" disabled={pending}>{pending ? "Connexion…" : "Se connecter"}</button>
    </form>
  );
}
