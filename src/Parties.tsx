import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { BusyButton, toast } from "./ui";
import "./parties.css";

type Party = { id: string; name: string; phone: string; email: string | null; address: string | null; area_id: string | null; area_name: string | null; is_customer: boolean; is_supplier: boolean; is_active: boolean; credit_limit: number; balance: number; last_activity: string | null; total: number };
type Area = { id: string; name: string };
const SIZE = 25;
const money = (n: number) => (n === 0 ? "0" : `${Math.abs(n).toLocaleString()} ${n > 0 ? "Dr" : "Cr"}`);

export default function Parties({ companyId, role }: { companyId: string; role: "customer" | "supplier" }) {
  const [rows, setRows] = useState<Party[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(0);
  const [msg, setMsg] = useState("");
  const [edit, setEdit] = useState<Partial<Party> | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("list_parties", { p_company: companyId, p_role: role, p_search: search.trim(), p_status: status, p_limit: SIZE, p_offset: page * SIZE });
    if (error) setMsg(error.message); else setRows(data as Party[]);
  }, [companyId, role, search, status, page]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const remove = async (p: Party) => {
    if (!window.confirm(`Delete ${p.name}?`)) return;
    const { error } = await supabase.rpc("delete_party", { p_party: p.id });
    setMsg(error ? error.message : "");
    if (!error) { toast("Deleted"); void load(); }
  };
  const total = rows[0]?.total ?? 0;

  return (
    <div className="card">
      <div className="bar">
        <input aria-label="Search" placeholder="Search name or phone" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} />
        {["all", "active", "inactive"].map((s) => (
          <button key={s} className={s === status ? "chip on" : "chip"} onClick={() => { setStatus(s); setPage(0); }}>{s}</button>
        ))}
        <button className="primary" onClick={() => setEdit({ is_customer: role === "customer", is_supplier: role === "supplier", is_active: true })}>+ Add {role}</button>
      </div>
      {msg && <p role="alert">{msg}</p>}
      <div className="scroll">
        <table>
          <thead><tr><th>Name</th><th>Area</th><th>Last activity</th><th>Balance</th><th>Credit limit</th><th>Type</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={p.is_active ? "" : "off"}>
                <td><button className="link" onClick={() => setMsg(`${p.name}: the ledger (SOA) screen is not built yet.`)}>{p.name}</button><small>{p.phone}</small></td>
                <td>{p.area_name ?? "—"}</td>
                <td>{p.last_activity ?? "—"}</td>
                <td>{money(Number(p.balance))}</td>
                <td>{Number(p.credit_limit) ? Number(p.credit_limit).toLocaleString() : "—"}</td>
                <td>{p.is_customer && p.is_supplier ? "Both" : p.is_customer ? "Customer" : "Supplier"}</td>
                <td>{p.is_active ? "Active" : "Inactive"}</td>
                <td>
                  <details><summary aria-label="Actions">⋮</summary>
                    <button onClick={() => setEdit(p)}>Edit</button>
                    <button onClick={() => remove(p)}>Delete</button>
                  </details>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8}>No records found.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="bar">
        <span>{total} records</span>
        <button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
        <button disabled={(page + 1) * SIZE >= total} onClick={() => setPage(page + 1)}>Next</button>
      </div>
      {edit && <Form companyId={companyId} party={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); setMsg(""); void load(); }} />}
    </div>
  );
}

function useAreas(companyId: string) {
  const [areas, setAreas] = useState<Area[]>([]);
  const load = useCallback(async () => {
    const { data } = await supabase.from("areas").select("id,name").eq("company_id", companyId).eq("is_active", true).order("name");
    setAreas(data ?? []);
  }, [companyId]);
  useEffect(() => { void load(); }, [load]);
  return { areas, load };
}

function Form({ companyId, party, onClose, onSaved }: { companyId: string; party: Partial<Party>; onClose: () => void; onSaved: () => void }) {
  const { areas } = useAreas(companyId);
  const [area, setArea] = useState(party.area_id ?? "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [id, setId] = useState(party.id);
  const today = new Date().toISOString().slice(0, 10);
  const [opening, setOpening] = useState({ amount: "", side: party.is_customer === false ? "credit" : "debit", date: today });
  const [locked, setLocked] = useState(false);
  const [ready, setReady] = useState(!party.id);
  useEffect(() => {
    if (!party.id) return;
    void supabase.rpc("get_party_opening", { p_party: party.id }).then(({ data, error }) => {
      const o = (data as { amount: number; side: string; entry_date: string | null; locked: boolean }[] | null)?.[0];
      if (error || !o) return setMsg(error?.message ?? "Could not load the opening balance.");
      setOpening((c) => ({ amount: Number(o.amount) ? String(Number(o.amount)) : "", side: Number(o.amount) ? o.side : c.side, date: o.entry_date ?? today }));
      setLocked(o.locked);
      setReady(true);
    });
  }, [party.id]);
  const start = party.is_customer && party.is_supplier ? "both" : party.is_supplier ? "supplier" : "customer";

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const type = text("type");
    const values = {
      name: text("name"), phone: text("phone"), email: text("email") || null, address: text("address") || null,
      area_id: area || null, credit_limit: Number(text("credit_limit") || 0),
      is_customer: type !== "supplier", is_supplier: type !== "customer", is_active: text("status") === "active",
    };
    if (!values.name || !values.phone) return setMsg("Name and phone are required.");
    setBusy(true);
    const { data, error } = id
      ? await supabase.from("parties").update(values).eq("id", id).select("id").single()
      : await supabase.from("parties").insert({ ...values, company_id: companyId }).select("id").single();
    if (error) { setBusy(false); return setMsg(error.message); }
    const saved = (data as { id: string }).id;
    setId(saved); // a retry must update this party, not add it twice
    const amount = Number(opening.amount || 0);
    if (!locked && (amount > 0 || party.id)) {
      const res = await supabase.rpc("set_party_opening", { p_party: saved, p_amount: amount, p_side: opening.side, p_date: opening.date });
      if (res.error) { setBusy(false); return setMsg(`Party saved, but the opening balance was not: ${res.error.message}`); }
    }
    setBusy(false);
    toast("Saved");
    onSaved();
  };

  return (
    <div className="modal" role="dialog" aria-modal="true">
      <form onSubmit={save}>
        <h2>{party.id ? "Edit" : "New"} party</h2>
        <label>Party Name *<input name="name" required defaultValue={party.name ?? ""} /></label>
        <label>Contact Number *<input name="phone" type="tel" required defaultValue={party.phone ?? ""} /></label>
        <label>Email Address<input name="email" type="email" defaultValue={party.email ?? ""} /></label>
        <label>Area / City
          <select value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">No area</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label>Street Address<input name="address" defaultValue={party.address ?? ""} /></label>
        <label>Party Type<select name="type" defaultValue={start}><option value="customer">Customer</option><option value="supplier">Supplier</option><option value="both">Both</option></select></label>
        <label>Party Status<select name="status" defaultValue={party.is_active === false ? "inactive" : "active"}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
        <label>Credit Limit<input name="credit_limit" type="number" min="0" step="any" defaultValue={party.credit_limit || ""} /></label>
        <fieldset disabled={locked || !ready}>
          <legend>Opening balance</legend>
          <input aria-label="Opening amount" type="number" min="0" step="0.01" placeholder="Amount" value={opening.amount} onChange={(e) => setOpening({ ...opening, amount: e.target.value })} />
          <select aria-label="Debit or credit" value={opening.side} onChange={(e) => setOpening({ ...opening, side: e.target.value })}>
            <option value="debit">Debit (they owe us)</option>
            <option value="credit">Credit (we owe them)</option>
          </select>
          <input aria-label="Opening date" type="date" required value={opening.date} onChange={(e) => setOpening({ ...opening, date: e.target.value })} />
          {locked && <small>Locked: this party has transactions.</small>}
        </fieldset>
        {msg && <p role="alert">{msg}</p>}
        <div className="bar"><BusyButton className="primary" busy={busy} disabled={!ready}>Save</BusyButton><button type="button" onClick={id && !party.id ? onSaved : onClose}>Cancel</button></div>
      </form>
    </div>
  );
}

export function AreaList({ companyId }: { companyId: string }) {
  const { areas, load } = useAreas(companyId);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    const { error } = await supabase.from("areas").insert({ company_id: companyId, name: name.trim() });
    setMsg(error ? error.message : "");
    setBusy(false);
    if (!error) { setName(""); toast("Area added"); void load(); }
  };
  return (
    <div className="card">
      <form className="bar" onSubmit={add}>
        <input aria-label="Area or city name" placeholder="Area / city name" value={name} onChange={(e) => setName(e.target.value)} />
        <BusyButton className="primary" busy={busy}>+ Add area</BusyButton>
      </form>
      {msg && <p role="alert">{msg}</p>}
      <ul>{areas.map((a) => <li key={a.id}>{a.name}</li>)}</ul>
    </div>
  );
}
