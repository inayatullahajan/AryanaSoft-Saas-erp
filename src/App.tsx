import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import Shell from "./Shell";
import { BusyButton, notify } from "./ui";

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [company, setCompany] = useState<{ id: string; name: string } | null | undefined>(undefined);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  const loadCompany = async () => {
    setError("");
    const { data, error } = await supabase.from("company_members")
      .select("company_id, companies(name)").eq("user_id", userId!).eq("is_active", true).limit(1);
    if (error) return setError(error.message);
    const row = data[0] as unknown as { company_id: string; companies: { name: string } } | undefined;
    setCompany(row ? { id: row.company_id, name: row.companies.name } : null);
  };
  useEffect(() => { setCompany(undefined); if (userId) void loadCompany(); }, [userId]);

  if (session === undefined) return <p className="center">Loading…</p>;
  if (!session) return <Login />;
  if (error) return <div className="center"><p role="alert">{error}</p><button onClick={loadCompany}>Try again</button></div>;
  if (company === undefined) return <p className="center">Loading…</p>;
  if (company === null) return <NewCompany onDone={loadCompany} />;
  return <Shell company={company.name} companyId={company.id} />;
}

function Login() {
  const [signup, setSignup] = useState(false);
  const setMsg = notify;
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const creds = { email: String(f.get("email")), password: String(f.get("password")) };
    setBusy(true); setMsg("");
    const { data, error } = signup
      ? await supabase.auth.signUp({ ...creds, options: { emailRedirectTo: location.origin } })
      : await supabase.auth.signInWithPassword(creds);
    setBusy(false);
    if (error) setMsg(error.message);
    else if (!data.session) setMsg("Check your email to confirm your account, then sign in.");
  };
  return (
    <form className="auth" onSubmit={submit}>
      <h1>AryanaSoft</h1>
      <label>Email<input name="email" type="email" required autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength={8} autoComplete={signup ? "new-password" : "current-password"} /></label>
      <BusyButton className="primary" busy={busy} busyText="Please wait…">{signup ? "Create account" : "Sign in"}</BusyButton>
      <button type="button" onClick={() => { setSignup(!signup); setMsg(""); }}>{signup ? "I already have an account" : "Create a new account"}</button>
    </form>
  );
}

function NewCompany({ onDone }: { onDone: () => void }) {
  const setMsg = notify;
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name")).trim();
    const { error } = await supabase.rpc("create_company", { p_name: name, p_costing: String(f.get("costing")) });
    setBusy(false);
    if (error) setMsg(error.message); else onDone();
  };
  return (
    <form className="auth" onSubmit={submit}>
      <h1>Set up your company</h1>
      <label>Company name<input name="name" required /></label>
      <label>Inventory Costing Method
        <select name="costing" defaultValue="weighted_average">
          <option value="weighted_average">Weighted Average Cost</option>
          <option value="fifo">FIFO (First In, First Out)</option>
        </select>
        <small>This is chosen once and cannot be changed later.</small>
      </label>
      <BusyButton className="primary" busy={busy}>Create company</BusyButton>
      <button type="button" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </form>
  );
}
