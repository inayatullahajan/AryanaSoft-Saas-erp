import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { BusyButton, notify, toast } from "./ui";
import { money } from "./format";
import { DateTime, useEntryTimes } from "./DateTime";
import { useVoucher } from "./Voucher";

type Item = { product_id: string; name: string; sku: string | null; unit: string | null; track_expiry: boolean; system_qty: number };
type Entry = { item: Item; quantity: string; lot_no: string; expiry_date: string };
type Count = { id: string; count_date: string; kind: string; warehouse: string; status: string; notes: string | null; items: string; transaction_id: string | null };

export default function StockAudit({ companyId, warehouses }: { companyId: string; warehouses: { id: string; name: string }[] }) {
  const [kind, setKind] = useState<"count" | "writeoff">("count");
  const [warehouse, setWarehouse] = useState("");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [history, setHistory] = useState<Count[]>([]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [version, setVersion] = useState(0);

  const times = useEntryTimes(companyId, history.map((h) => h.id));
  const { open, viewer } = useVoucher(companyId);
  const [page, setPage] = useState(0);
  const loadHistory = useCallback(async () => {
    const { data, error } = await supabase.rpc("list_stock_counts", { p_company: companyId, p_offset: page * 25 });
    if (error) notify(error.message); else setHistory(data as Count[]);
  }, [companyId, page]);
  useEffect(() => { void loadHistory(); }, [loadHistory]);
  useEffect(() => {
    if (!warehouse) return setItems([]);
    let live = true;
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc("count_sheet", { p_company: companyId, p_warehouse: warehouse, p_search: search.trim() });
      if (error) notify(error.message); else if (live) setItems(data as Item[]);
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [companyId, warehouse, search, version]);

  const reset = () => { setEntries({}); setNotes(""); setKey(crypto.randomUUID()); };
  const set = (item: Item, field: "quantity" | "lot_no" | "expiry_date", value: string) =>
    setEntries((e) => ({ ...e, [item.product_id]: { ...(e[item.product_id] ?? { item, quantity: "", lot_no: "", expiry_date: "" }), [field]: value } }));
  const filled = Object.values(entries).filter((e) => e.quantity !== "");

  const save = async () => {
    if (!filled.length) return notify("Enter a quantity for at least one item.");
    if (!window.confirm(`Save ${filled.length} item(s)? Posted entries cannot be edited.`)) return;
    setBusy(true);
    const lines = filled.map((e) => ({ product_id: e.item.product_id, quantity: Number(e.quantity), lot_no: e.lot_no || null, expiry_date: e.expiry_date || null }));
    const { data, error } = await supabase.rpc("save_stock_count", { p_company: companyId, p_warehouse: warehouse, p_kind: kind, p_lines: lines, p_notes: notes || null, p_key: key });
    setBusy(false);
    if (error) return notify(error.message);
    toast(data === "posted" ? "Stock updated" : "Sent for approval");
    reset(); setVersion((v) => v + 1); void loadHistory();
  };
  const decide = async (id: string, approve: boolean) => {
    const { error } = await supabase.rpc("decide_stock_count", { p_id: id, p_approve: approve });
    if (error) return notify(error.message);
    toast(approve ? "Approved and posted" : "Rejected"); setVersion((v) => v + 1); void loadHistory();
  };

  return (
    <>
      <div className="bar">
        {([["count", "Physical Count"], ["writeoff", "Write-off"]] as const).map(([k, l]) => <button key={k} className={k === kind ? "chip on" : "chip"} onClick={() => { setKind(k); reset(); }}>{l}</button>)}
      </div>
      <div className="fields">
        <label>Warehouse<select value={warehouse} onChange={(e) => { setWarehouse(e.target.value); reset(); }}><option value="">Select warehouse</option>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
        <label>Search Item<input value={search} placeholder="Name, SKU or barcode" onChange={(e) => setSearch(e.target.value)} /></label>
        <label>{kind === "writeoff" ? "Reason *" : "Remarks"}<input value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} /></label>
      </div>
      <div className="scroll"><table>
        <thead><tr><th>Item Name</th><th>System Stock</th><th>{kind === "count" ? "Counted Quantity" : "Write-off Quantity"}</th><th>Difference</th><th>Lot / Expiry (extra stock)</th></tr></thead>
        <tbody>
          {items.map((i) => {
            const e = entries[i.product_id];
            const diff = e && e.quantity !== "" ? (kind === "count" ? Number(e.quantity) - Number(i.system_qty) : -Number(e.quantity)) : null;
            return (
              <tr key={i.product_id}>
                <td>{i.name}<small>{i.sku}</small></td><td>{money(i.system_qty)} {i.unit}</td>
                <td><input aria-label={`Quantity for ${i.name}`} type="number" min="0" step="any" value={e?.quantity ?? ""} onChange={(x) => set(i, "quantity", x.target.value)} /></td>
                <td className={diff !== null && diff < 0 ? "warn" : ""}>{diff === null ? "—" : `${diff > 0 ? "+" : ""}${money(diff)}`}</td>
                <td>{i.track_expiry && diff !== null && diff > 0 && (
                  <div className="bar"><input aria-label="Lot number" placeholder="Lot" value={e?.lot_no ?? ""} onChange={(x) => set(i, "lot_no", x.target.value)} /><input aria-label="Expiry date" type="date" value={e?.expiry_date ?? ""} onChange={(x) => set(i, "expiry_date", x.target.value)} /></div>
                )}</td>
              </tr>
            );
          })}
          {!items.length && <tr><td colSpan={5}>{warehouse ? "No items found." : "Select a warehouse to start."}</td></tr>}
        </tbody>
      </table></div>
      <div className="bar"><span>{filled.length} item(s) entered</span><BusyButton type="button" className="primary" busy={busy} disabled={!filled.length} onClick={save}>Save {kind === "count" ? "Count" : "Write-off"}</BusyButton></div>

      <h2>Audit History</h2>
      <div className="scroll"><table>
        <thead><tr><th>Date</th><th>Type</th><th>Warehouse</th><th>Differences</th><th>Remarks</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {history.slice(0, 25).map((h) => (
            <tr key={h.id}><td><DateTime date={h.count_date} at={times[h.id]} /></td><td>{h.kind === "count" ? "Physical Count" : "Write-off"}</td><td>{h.warehouse}</td><td>{h.transaction_id ? <button className="link" onClick={() => open(h.transaction_id!)}>{h.items}</button> : h.items}</td><td>{h.notes}</td><td>{h.status}</td>
              <td>{h.status === "pending" && <><button onClick={() => decide(h.id, true)}>Approve</button><button onClick={() => decide(h.id, false)}>Reject</button></>}</td></tr>
          ))}
          {!history.length && <tr><td colSpan={7}>No audits yet.</td></tr>}
        </tbody>
      </table></div>
      <div className="bar"><button className="chip" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1}</span><button className="chip" disabled={history.length <= 25} onClick={() => setPage(page + 1)}>Next</button></div>
      {viewer}
    </>
  );
}
