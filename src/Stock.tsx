import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { BusyButton, notify } from "./ui";
import { fmtDate } from "./format";
import { DateTime, useEntryTimes } from "./DateTime";
import { useVoucher } from "./Voucher";

const today = () => new Date().toISOString().slice(0, 10);
type Row = { posting_date: string; document: string; kind: string; warehouse: string; party: string | null; qty_in: number; qty_out: number; unit_cost: number | null; balance: number };
const HEAD = ["Date", "Document No.", "Transaction Type", "Warehouse", "Party", "Qty In", "Qty Out", "Unit Cost", "Running Balance"];
const cells = (r: Row) => [fmtDate(r.posting_date), r.document, r.kind.replace(/_/g, " "), r.warehouse, r.party ?? "", r.qty_in, r.qty_out, r.unit_cost ?? "", r.balance];

export function ProductLedger({ companyId, product, onBack }: { companyId: string; product: { id: string; name: string }; onBack: () => void }) {
  const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today());
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState("Loading…");
  useEffect(() => {
    setMsg("Loading…");
    void supabase.rpc("product_ledger", { p_company: companyId, p_product: product.id, p_from: from, p_to: to }).then(({ data, error }) => {
      setRows((data as Row[] | null) ?? []);
      setMsg(error ? error.message : data?.length ? "" : "No transactions in this period.");
    });
  }, [companyId, product.id, from, to]);

  const times = useEntryTimes(companyId, rows.map((r) => r.document));
  const { open, viewer } = useVoucher(companyId);
  const exportCsv = () => {
    const safe = (v: string | number) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    const csv = [HEAD, ...rows.map(cells)].map((r) => r.map(safe).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
    a.download = `ledger-${product.name}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="card">
      <h2>{product.name}: Stock Ledger</h2>
      <div className="bar">
        <button className="chip" onClick={onBack}>← Back</button>
        <label>From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button className="chip" disabled={!rows.length} onClick={exportCsv}>Export to Excel (CSV)</button>
        <button className="chip" onClick={() => window.print()}>Print / PDF</button>
      </div>
      {msg && <p>{msg}</p>}
      <div className="scroll">
        <table>
          <thead><tr>{HEAD.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{cells(r).map((c, j) => <td key={j}>{j === 0 ? <DateTime date={r.posting_date} at={times[r.document]} /> : j === 1 ? <button className="link" onClick={() => open(r.document)}>{r.document}</button> : c}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {viewer}
    </div>
  );
}

export function OpeningStock({ companyId, product, onClose, onSaved }: { companyId: string; product: { id: string; name: string }; onClose: () => void; onSaved: () => void }) {
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const setMsg = notify;
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data } = await supabase.from("warehouses").select("id,name").eq("company_id", companyId).eq("is_active", true).eq("kind", "normal").order("name");
    setWarehouses(data ?? []);
  }, [companyId]);
  useEffect(() => { void load(); }, [load]);

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    const { error } = await supabase.rpc("add_opening_stock", { p_product: product.id, p_warehouse: f.get("warehouse"), p_quantity: Number(f.get("qty")), p_unit_cost: Number(f.get("cost")), p_date: f.get("date"), p_lot: f.get("lot") || null, p_expiry: f.get("expiry") || null });
    setBusy(false);
    if (error) setMsg(error.message); else onSaved();
  };

  return (
    <div className="modal" role="dialog" aria-modal="true">
      <form onSubmit={save}>
        <h2>Opening Stock: {product.name}</h2>
        <label>Warehouse<select name="warehouse" required>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
        <label>Quantity<input name="qty" type="number" min="0" step="any" required /></label>
        <label>Unit Cost<input name="cost" type="number" min="0" step="any" required /></label>
        <label>Lot / Batch No.<input name="lot" maxLength={60} placeholder="Automatic if left empty" /></label>
        <label>Expiry Date<input name="expiry" type="date" /></label>
        <label>Entry Date<input name="date" type="date" defaultValue={today()} required /></label>
        <div className="bar"><BusyButton className="primary" busy={busy}>Save Opening Stock</BusyButton><button type="button" onClick={onClose}>Cancel</button></div>
      </form>
    </div>
  );
}
