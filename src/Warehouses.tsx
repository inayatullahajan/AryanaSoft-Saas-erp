import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { BusyButton, notify, toast } from "./ui";
import { Combo, type ComboOption } from "./Combo";
import { money } from "./format";
import Lots from "./Lots";
import Products from "./Products";
import Reports from "./Reports";
import { DateTime, useEntryTimes } from "./DateTime";
import { useVoucher } from "./Voucher";
import StockAudit from "./StockAudit";
import "./parties.css";

type Warehouse = { id: string; code: string; name: string; kind: string; is_active: boolean; quantity: number; value: number | null };
type Transfer = { id: string; ref: string; posting_date: string; status: string; from_name: string; to_name: string; items: string; notes: string | null };
type Line = { product_id: string; name: string; quantity: number };
const today = () => new Date().toISOString().slice(0, 10);

export default function Warehouses({ companyId, initialTab = "Items", stockFilter = "all" }: { companyId: string; initialTab?: string; stockFilter?: string }) {
  const [tab, setTab] = useState(initialTab);
  const [list, setList] = useState<Warehouse[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [edit, setEdit] = useState<Partial<Warehouse> | null>(null);
  const [busy, setBusy] = useState(false);

  const times = useEntryTimes(companyId, transfers.map((t) => t.id));

  const { open, viewer } = useVoucher(companyId);

  const [page, setPage] = useState(0);

  const load = useCallback(async () => {
    const [w, t] = await Promise.all([supabase.rpc("list_warehouses", { p_company: companyId }), supabase.rpc("list_transfers", { p_company: companyId, p_offset: page * 25 })]);
    const error = w.error ?? t.error;
    if (error) return notify(error.message);
    setList(w.data as Warehouse[]);
    setTransfers(t.data as Transfer[]);
  }, [companyId, page]);
  useEffect(() => { void load(); }, [load]);

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const values = { name: String(f.get("name")).trim(), kind: String(f.get("kind")), is_active: f.get("status") === "active" };
    if (!values.name) return notify("Warehouse Name is required.");
    setBusy(true);
    let error;
    if (edit?.id) ({ error } = await supabase.from("warehouses").update(values).eq("id", edit.id).select("id").single());
    else {
      const branch = await supabase.from("branches").select("id").eq("company_id", companyId).eq("is_active", true).order("created_at").limit(1).single();
      error = branch.error ?? (await supabase.from("warehouses").insert({ ...values, company_id: companyId, branch_id: branch.data!.id })).error;
    }
    setBusy(false);
    if (error) return notify(error.message);
    setEdit(null); toast("Warehouse saved"); void load();
  };

  const reverse = async (t: Transfer) => {
    const reason = window.prompt(`Reason for reversing ${t.ref}:`)?.trim();
    if (!reason) return;
    const { error } = await supabase.rpc("reverse_transaction", { p_id: t.id, p_reason: reason, p_posting_date: today(), p_idempotency_key: crypto.randomUUID() });
    if (error) return notify(error.message);
    toast("Transfer reversed"); void load();
  };

  return (
    <div className="tabbed">
      <div className="pagehead">
        <h1>Inventory</h1>
        {tab === "Warehouses" && <button className="primary" onClick={() => setEdit({ is_active: true, kind: "normal" })}>+ Add Warehouse</button>}
      </div>
      <div className="tabs" role="tablist">
        {["Items", "Warehouses", "Stock Transfer", "Transfer History", "Lots & Expiry", "Stock Audit", "Reports"].map((t) => <button key={t} role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{t}</button>)}
      </div>

      {tab === "Warehouses" && (
        <div className="scroll"><table>
          <thead><tr><th>Code</th><th>Warehouse Name</th><th>Type</th><th>Units in Stock</th><th>Stock Value</th><th>Status</th><th></th></tr></thead>
          <tbody>{list.map((w) => (
            <tr key={w.id} className={w.is_active ? "" : "off"}>
              <td>{w.code}</td><td>{w.name}</td><td>{w.kind === "damaged" ? "Damaged Stock" : "Saleable"}</td><td>{money(w.quantity)}</td>
              <td>{w.value === null ? "Hidden" : money(w.value)}</td><td>{w.is_active ? "Active" : "Inactive"}</td>
              <td><button onClick={() => setEdit(w)}>Edit</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}

      {tab === "Stock Transfer" && <TransferForm companyId={companyId} warehouses={list.filter((w) => w.is_active)} onSaved={() => { void load(); setTab("Transfer History"); }} />}

      {tab === "Transfer History" && (
        <div className="scroll"><table>
          <thead><tr><th>Date</th><th>Reference</th><th>From</th><th>To</th><th>Items</th><th>Remarks</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {transfers.slice(0, 25).map((t) => (
              <tr key={t.id}><td><DateTime date={t.posting_date} at={times[t.id]} /></td><td><button className="link" onClick={() => open(t.id)}>{t.ref}</button></td><td>{t.from_name}</td><td>{t.to_name}</td><td>{t.items}</td><td>{t.notes}</td><td>{t.status}</td>
                <td>{t.status === "posted" && <button onClick={() => reverse(t)}>Reverse</button>}</td></tr>
            ))}
            {!transfers.length && <tr><td colSpan={8}>No transfers yet.</td></tr>}
          </tbody>
        </table></div>
      )}

      {tab === "Transfer History" && <div className="bar"><button className="chip" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1}</span><button className="chip" disabled={transfers.length <= 25} onClick={() => setPage(page + 1)}>Next</button></div>}
      {tab === "Lots & Expiry" && <Lots companyId={companyId} />}

      {tab === "Stock Audit" && <StockAudit companyId={companyId} warehouses={list.filter((w) => w.is_active)} />}

      {tab === "Items" && <Products companyId={companyId} initialStatus={stockFilter} />}
      {tab === "Reports" && <Reports companyId={companyId} />}

      {viewer}
      {edit && (
        <div className="modal" role="dialog" aria-modal="true">
          <form onSubmit={save}>
            <h2>{edit.id ? "Edit Warehouse" : "New Warehouse"}</h2>
            <label>Warehouse Name *<input name="name" required defaultValue={edit.name ?? ""} /></label>
            <label>Warehouse Type<select name="kind" defaultValue={edit.kind}><option value="normal">Saleable</option><option value="damaged">Damaged Stock</option></select></label>
            <label>Status<select name="status" defaultValue={edit.is_active ? "active" : "inactive"}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
            <div className="bar"><BusyButton className="primary" busy={busy}>Save Warehouse</BusyButton><button type="button" onClick={() => setEdit(null)}>Cancel</button></div>
          </form>
        </div>
      )}
    </div>
  );
}

function TransferForm({ companyId, warehouses, onSaved }: { companyId: string; warehouses: Warehouse[]; onSaved: () => void }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [text, setText] = useState("");
  const [options, setOptions] = useState<ComboOption[]>([]);
  const [picked, setPicked] = useState<ComboOption | null>(null);
  const [available, setAvailable] = useState(0);
  const [qty, setQty] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());

  useEffect(() => {
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc("list_products", { p_company: companyId, p_search: text.trim(), p_status: "all", p_limit: 5 });
      setOptions((data as { id: string; name: string }[] | null)?.map((p) => ({ id: p.id, name: p.name })) ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [companyId, text]);
  useEffect(() => {
    setAvailable(0);
    if (!picked || !from) return;
    let live = true;
    void supabase.rpc("warehouse_stock", { p_product: picked.id, p_warehouse: from, p_date: date }).then(({ data, error }) => {
      if (error) notify(error.message); else if (live) setAvailable(Number(data));
    });
    return () => { live = false; };
  }, [picked, from, date]);

  const add = () => {
    const quantity = Number(qty);
    if (!from || !picked || !(quantity > 0)) return notify("Select source warehouse, item and quantity.");
    const already = lines.find((l) => l.product_id === picked.id)?.quantity ?? 0;
    if (already + quantity > available) return notify(`Only ${money(available)} available in the source warehouse.`);
    setLines([...lines.filter((l) => l.product_id !== picked.id), { product_id: picked.id, name: picked.name, quantity: already + quantity }]);
    setText(""); setPicked(null); setQty("");
  };
  const save = async () => {
    if (!from || !to || from === to || !lines.length) return notify("Select two different warehouses and add items.");
    setBusy(true);
    const { data, error } = await supabase.rpc("save_stock_transfer", { p_company: companyId, p_from: from, p_to: to, p_date: date, p_lines: lines, p_notes: notes, p_key: key });
    setBusy(false);
    if (error) return notify(error.message);
    toast(`Stock Transfer ${data} saved`); setLines([]); setKey(crypto.randomUUID()); onSaved();
  };
  const select = (label: string, value: string, set: (v: string) => void) => (
    <label>{label}<select value={value} onChange={(e) => set(e.target.value)}><option value="">Select warehouse</option>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
  );

  return (
    <>
      <div className="fields">
        {select("From Warehouse", from, (v) => { setFrom(v); setLines([]); })}
        {select("To Warehouse", to, setTo)}
        <label>Posting Date<input type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Remarks<input value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} /></label>
      </div>
      <div className="fields">
        <Combo label="Item" value={text} options={options} onType={(v) => { setText(v); setPicked(null); }} onPick={(o) => { setText(o.name); setPicked(o); }} />
        <label>Available<input disabled value={picked && from ? money(available) : ""} /></label>
        <label>Quantity<input type="number" min="0" step="any" placeholder="0" value={qty} onChange={(e) => setQty(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} /></label>
        <button type="button" className="chip" onClick={add}>Add Item</button>
      </div>
      <div className="scroll"><table>
        <thead><tr><th>Item Name</th><th>Quantity</th><th></th></tr></thead>
        <tbody>
          {lines.map((l) => <tr key={l.product_id}><td>{l.name}</td><td>{money(l.quantity)}</td><td><button aria-label="Remove" onClick={() => setLines(lines.filter((x) => x !== l))}>✕</button></td></tr>)}
          {!lines.length && <tr><td colSpan={3}>No items added.</td></tr>}
        </tbody>
      </table></div>
      <BusyButton type="button" className="primary" busy={busy} onClick={save}>Save & Post Transfer</BusyButton>
    </>
  );
}
