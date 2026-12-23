import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Brand, ThemeSwitch } from "../components/Shell";
import { Field } from "../components/ui";
import { source } from "../lib/source";
import { messageOf, useStore } from "../lib/store";

export function Login() {
  const { user } = useStore(), from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  const [email, setEmail] = useState(""), [pw, setPw] = useState(""), [show, setShow] = useState(false), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { document.title = "Sign in | Qwick Ads Admin"; }, []);
  if (user) return <Navigate to={from} replace />;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr("Enter your email address.");
    if (!pw) return setErr("Enter your password.");
    setBusy(true); setErr(null);
    try { await source.signIn(email.trim(), pw); } catch (x) { setErr(messageOf(x)); } finally { setBusy(false); }
  };
  return <div className="login">
    <main className="login-form"><div className="login-top"><Brand /><ThemeSwitch /></div>
      <form onSubmit={submit} noValidate><div><h1>Sign in</h1><p className="muted">Manage campaigns, tablets and areas.</p></div>
        <Field label="Email"><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <div className="field"><label className="label" htmlFor="pw">Password</label><div className="pw"><input id="pw" type={show ? "text" : "password"} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /><button type="button" className="icon-btn" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</button></div></div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? "Signing in" : "Sign in"}</button>
        {source.openDemo && <div className="login-demo"><button type="button" className="btn" onClick={() => source.openDemo!()}>Open demo</button><p className="hint">The demo uses made-up data and needs no account.</p></div>}
      </form><p className="hint login-help">Trouble signing in? <a href="mailto:support@cabspromo.com">support@cabspromo.com</a></p></main>
    <div className="login-art" aria-hidden><img src="/login-cab.webp" alt="" width="1920" height="2000" /></div>
  </div>;
}
