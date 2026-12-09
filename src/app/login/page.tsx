import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  return (
    <main className="login">
      <div className="login-box">
        <h1>Documents QSE</h1>
        <LoginForm />
      </div>
    </main>
  );
}
