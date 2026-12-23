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
  const [first, setFirst] = useState(false), [code, setCode] = useState("");
  useEffect(() => { document.title = "Sign in | Qwick Ads Admin"; }, []);
  useEffect(() => { source.needsSetup?.().then(setFirst, () => {}); }, []);
  if (user) return <Navigate to={from} replace />;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr("Enter your email address.");
    if (!pw) return setErr("Enter your password.");
    if (first && !code.trim()) return setErr("Enter the setup code.");
    if (first && pw.length < 10) return setErr("Use a password of at least 10 characters.");
    setBusy(true); setErr(null);
    try { await (first && source.setup ? source.setup(code, email.trim(), pw) : source.signIn(email.trim(), pw)); } catch (x) { setErr(messageOf(x)); } finally { setBusy(false); }
  };
  return <div className="login">
    <main className="login-form"><div className="login-top"><Brand /><ThemeSwitch /></div>
      <form onSubmit={submit} noValidate><div><h1>{first ? "Create your account" : "Sign in"}</h1><p className="muted">{first ? "This is the first admin of the panel." : "Manage campaigns, tablets and areas."}</p></div>
        {first && <Field label="Setup code" hint="It comes with the handover of the panel."><input autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></Field>}
        <Field label="Email"><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <div className="field"><label className="label" htmlFor="pw">Password</label><div className="pw"><input id="pw" type={show ? "text" : "password"} autoComplete={first ? "new-password" : "current-password"} value={pw} onChange={(e) => setPw(e.target.value)} /><button type="button" className="icon-btn" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</button></div></div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? "One moment" : first ? "Create account" : "Sign in"}</button>
        {source.openDemo && <div className="login-demo"><button type="button" className="btn" onClick={() => source.openDemo!()}>Open demo</button><p className="hint">The demo uses made-up data and needs no account.</p></div>}
      </form><p className="hint login-help">Trouble signing in? <a href="mailto:support@cabspromo.com">support@cabspromo.com</a></p></main>
    <div className="login-art" aria-hidden><img src="/login-cab.webp" alt="" width="1920" height="2000" /></div>
  </div>;
}
