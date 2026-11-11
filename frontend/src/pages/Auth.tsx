import { FormEvent, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, type User } from "../lib/api";
import { useAuth } from "../lib/auth-context";

type AuthResponse = { data: { user: User; accessToken: string } };
function AuthForm({ register }: { register?: boolean }) { const navigate = useNavigate(); const location = useLocation(); const { setSession } = useAuth(); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setError(""); const form = new FormData(event.currentTarget); try { const body = { email: String(form.get("email")), password: String(form.get("password")), ...(register ? { name: String(form.get("name")) } : {}) }; const result = await api<AuthResponse>(`/api/auth/${register ? "register" : "login"}`, undefined, { method: "POST", body: JSON.stringify(body) }); setSession({ user: result.data.user, token: result.data.accessToken }); navigate(location.state?.from ?? "/", { replace: true }); } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to authenticate."); } finally { setBusy(false); } }
  return <div className="auth"><form onSubmit={submit} className="card"><h1>OpsBridge</h1><h2>{register ? "Create an account" : "Sign in"}</h2>{register && <label>Name<input name="name" required maxLength={120} /></label>}<label>Email<input name="email" type="email" required /></label><label>Password<input name="password" type="password" required minLength={12} /></label>{error && <p className="error">{error}</p>}<button disabled={busy}>{busy ? "Working…" : register ? "Register" : "Sign in"}</button><p>{register ? <>Already registered? <Link to="/login">Sign in</Link></> : <>Need an account? <Link to="/register">Register</Link></>}</p></form></div>; }
export const LoginPage = () => <AuthForm />;
export const RegisterPage = () => <AuthForm register />;
