import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Brand } from "../components/Shell";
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
    <main className="login-form"><Brand />
      <form onSubmit={submit} noValidate><div><h1>Sign in</h1><p className="muted">Manage campaigns, tablets and areas.</p></div>
        <Field label="Email"><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <div className="field"><label className="label" htmlFor="pw">Password</label><div className="pw"><input id="pw" type={show ? "text" : "password"} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /><button type="button" className="icon-btn" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</button></div></div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? "Signing in" : "Sign in"}</button>
        {source.openDemo && <><button type="button" className="btn" onClick={() => source.openDemo!()}>Open demo</button><p className="hint">The demo uses made-up data and needs no account.</p></>}
      </form><p className="hint">Trouble signing in? <a href="mailto:support@cabspromo.com">support@cabspromo.com</a></p></main>
    <div className="login-art" aria-hidden><SeatBack /></div>
  </div>;
}

/** The view a passenger has: a tablet fixed to the back of the front seat. */
const SeatBack = () => <svg viewBox="0 0 660 780" fill="none">
  <path d="M242 214v-62M418 214v-62" stroke="#8d98a5" strokeWidth="13" />
  <rect x="176" y="18" width="308" height="146" rx="52" fill="#1b2836" /><path d="M206 74c40-18 208-18 248 0" stroke="#33424f" strokeWidth="3" />
  <path d="M96 780V330c0-84 46-132 128-132h212c82 0 128 48 128 132v450z" fill="#1b2836" />
  <path d="M136 780V346c0-66 32-104 96-104h196c64 0 96 38 96 104v434" stroke="#33424f" strokeWidth="3" />
  <path d="M150 690h360v90H150z" fill="#142030" /><path d="M150 690h360" stroke="#33424f" strokeWidth="3" />
  <rect x="122" y="316" width="416" height="276" rx="22" fill="#05090d" /><rect x="140" y="334" width="380" height="240" rx="7" fill="#fff" />
  <circle cx="131" cy="454" r="2.5" fill="#33424f" />
  <image href="/logo.png" x="164" y="356" width="76" height="54" />
  <text x="164" y="462" fill="#0b1622" fontSize="33" fontWeight="650" letterSpacing="-1">Smart screens.</text>
  <text x="164" y="501" fill="#0b1622" fontSize="33" fontWeight="650" letterSpacing="-1">Powerful impact.</text>
  <path d="M164 544h332" stroke="#e1e5ea" strokeWidth="5" strokeLinecap="round" /><path d="M164 544h146" stroke="#5b18c9" strokeWidth="5" strokeLinecap="round" />
</svg>;
