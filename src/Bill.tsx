import { useCallback, useEffect, useRef, useState } from "react";
import { Combo } from "./Combo";
import { fmtDate } from "./format";
import { loadUnits, type ItemUnit } from "./Units";
import "./bill.css";
import { supabase } from "./supabase";
import { BusyButton, toast, notify } from "./ui";

type Supplier = { id: string; name: string; phone: string | null; address: string | null; balance: number };
type Item = { id: string; name: string; purchase_price: number; sale_price: number; stock: number; reorder_level: number; track_expiry: boolean; unit_name: string };
type Line = { product_id: string | null; name: string; quantity: number; price: number; sale_price: number; discount: number; lot_no: string | null; expiry_date: string | null; unit_id: string | null; unit: string; factor: number };
type Pay = { account_id: string; amount: string };
const today = () => new Date().toISOString().slice(0, 10);
const blank = { name: "", price: "", sale: "", qty: "", discount: "", lot: "", expiry: "" };
type Info = { first_visit: string | null; last_visit: string | null; invoices: number; sales: number; credit_limit: number; outstanding: number; today: string };
const ago = (date: string | null, now: string) => {
  if (!date) return "New";
  const d = Math.round((Date.parse(now) - Date.parse(date)) / 86400000);
  if (d <= 0) return "Today";
  if (d === 1) return "Yesterday";
  if (d < 7) return `${d} days ago`;
  if (d < 14) return "Last week";
  if (d < 30) return `${Math.floor(d / 7)} weeks ago`;
  if (d < 60) return "Last month";
  if (d < 365) return `${Math.floor(d / 30)} months ago`;
  return "Over a year ago";
};
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

export default function Bill({ companyId, kind }: { companyId: string; kind: "sale" | "purchase" }) {
  const sale = kind === "sale";
  const partyWord = sale ? "Customer" : "Supplier";
  const [notes, setNotes] = useState("");
  const [info, setInfo] = useState<Info | null>(null);
  const [saved, setSaved] = useState(0);
  const [available, setAvailable] = useState(0);
  const [sup, setSup] = useState({ name: "", phone: "", address: "" });
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [accounts, setAccounts] = useState<{ id: string; name: string; kind: string }[]>([]);
  const [head, setHead] = useState({ warehouse: "", invoice: "", docDate: today(), postDate: today(), discount: "" });
  const [percent, setPercent] = useState(false);
  const [cash, setCash] = useState("");
  const [split, setSplit] = useState(false);
  const itemRef = useRef<HTMLInputElement>(null);
  const [item, setItem] = useState(blank);
  const [lines, setLines] = useState<Line[]>([]);
  const [pays, setPays] = useState<Pay[]>([]);
  const setMsg = notify;
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());

  const supplier = suppliers.find((s) => same(s.name, sup.name));
  const found = items.find((i) => same(i.name, item.name));
  useEffect(() => {
    setInfo(null);
    if (!sale || !supplier) return;
    void supabase.rpc("customer_summary", { p_party: supplier.id }).then(({ data, error }) => { if (error) notify(error.message); else setInfo((data as Info[])[0] ?? null); });
  }, [sale, supplier?.id, saved]);

  const findSuppliers = useCallback(async () => {
    const { data } = await supabase.rpc("list_parties", { p_company: companyId, p_role: sale ? "customer" : "supplier", p_search: sup.name.trim(), p_status: "active", p_limit: 10 });
    setSuppliers((data as Supplier[] | null) ?? []);
  }, [companyId, sup.name, sale]);
  const findItems = useCallback(async () => {
    const { data } = await supabase.rpc("list_products", { p_company: companyId, p_search: item.name.trim(), p_status: "active", p_limit: 5 });
    setItems((data as Item[] | null) ?? []);
  }, [companyId, item.name]);
  useEffect(() => { const t = setTimeout(findSuppliers, 250); return () => clearTimeout(t); }, [findSuppliers]);
  useEffect(() => { const t = setTimeout(findItems, 250); return () => clearTimeout(t); }, [findItems]);
  useEffect(() => {
    void supabase.from("warehouses").select("id,name").eq("company_id", companyId).eq("is_active", true).eq("kind", "normal").order("name").then(({ data }) => {
      setWarehouses(data ?? []);
      setHead((h) => ({ ...h, warehouse: h.warehouse || (data?.[0]?.id ?? "") }));
    });
    void supabase.from("cash_bank_accounts").select("id,name,kind").eq("company_id", companyId).eq("is_active", true).order("name").then(({ data }) => setAccounts(data ?? []));
  }, [companyId]);
  useEffect(() => {
    if (found) setItem((i) => ({ ...i, price: String(Number(sale ? found.sale_price : found.purchase_price) || ""), sale: String(Number(found.sale_price) || "") }));
  }, [found?.id]);

  useEffect(() => {
    setAvailable(0);
    if (!found || !head.warehouse) return;
    let live = true;
    void supabase.rpc("warehouse_stock", { p_product: found.id, p_warehouse: head.warehouse, p_date: head.postDate }).then(({ data, error }) => {
      if (error) notify(error.message); else if (live) setAvailable(Number(data));
    });
    return () => { live = false; };
  }, [found?.id, head.warehouse, head.postDate, saved]);

  const [nextLot, setNextLot] = useState("");
  useEffect(() => {
    setNextLot("");
    if (!sale || !found?.track_expiry || !head.warehouse) return;
    let live = true;
    void supabase.rpc("lot_stock", { p_company: companyId, p_product: found.id, p_date: head.postDate }).then(({ data, error }) => {
      if (error) return notify(error.message);
      const next = (data as { warehouse_id: string; lot_no: string; expiry_date: string | null }[]).find((l) => l.warehouse_id === head.warehouse && (!l.expiry_date || l.expiry_date >= head.postDate));
      if (live) setNextLot(next ? `${next.lot_no}${next.expiry_date ? ` · expires ${fmtDate(next.expiry_date)}` : ""}` : "No unexpired stock");
    });
    return () => { live = false; };
  }, [found?.id, head.warehouse, head.postDate, saved]);

  const [scan, setScan] = useState("");
  const onScan = async () => {
    const code = scan.trim();
    if (!code) return;
    setScan("");
    const hit = await supabase.rpc("scan_item", { p_company: companyId, p_code: code });
    const match = (hit.data as { product_id: string; name: string; unit_id: string }[] | null)?.[0];
    if (!match) return setMsg(hit.error?.message ?? `No item has barcode ${code}.`);
    const [list, all] = await Promise.all([supabase.rpc("list_products", { p_company: companyId, p_search: match.name, p_status: "active", p_limit: 20 }), loadUnits(match.product_id)]);
    const p = (list.data as Item[] | null)?.find((x) => x.id === match.product_id);
    const u = all.find((x) => x.unit_id === match.unit_id);
    if (!p || !u) return setMsg("The scanned item could not be loaded.");
    const f = Number(u.factor);
    const selling = u.is_base ? Number(p.sale_price) : Number(u.sale_price ?? Number(p.sale_price) * f);
    const price = sale ? selling : Number(p.purchase_price) * f;
    if (!(price > 0) || (!sale && p.track_expiry)) { setItem({ ...blank, name: p.name }); return setMsg("Enter price or expiry for this item, then add it."); }
    setLines((old) => {
      const at = old.findIndex((l) => l.product_id === p.id && l.unit_id === u.unit_id && !l.expiry_date);
      if (at >= 0) return old.map((l, i) => (i === at ? { ...l, quantity: l.quantity + 1 } : l));
      return [...old, { product_id: p.id, name: p.name, quantity: 1, price, sale_price: sale ? 0 : selling, discount: 0, lot_no: null, expiry_date: null, unit_id: u.unit_id, unit: u.units_of_measure.name, factor: f }];
    });
  };
  const [units, setUnits] = useState<ItemUnit[]>([]);
  const [unitId, setUnitId] = useState("");
  useEffect(() => {
    setUnits([]); setUnitId("");
    if (!found) return;
    let live = true;
    void loadUnits(found.id).then((u) => { if (live) setUnits(u); });
    return () => { live = false; };
  }, [found?.id]);
  const unit = units.find((u) => u.unit_id === unitId) ?? units.find((u) => u.is_base);
  const factor = Number(unit?.factor ?? 1);
  const chooseUnit = (id: string) => {
    const u = units.find((x) => x.unit_id === id);
    if (!u || !found) return;
    setUnitId(id);
    const f = Number(u.factor);
    const selling = u.is_base ? Number(found.sale_price) : Number(u.sale_price ?? Number(found.sale_price) * f);
    const price = sale ? selling : Number(found.purchase_price) * f;
    setItem((i) => ({ ...i, price: String(price || ""), sale: String(selling || "") }));
  };

  const addLine = () => {
    if (!sale && found?.track_expiry && !item.expiry) return setMsg("Enter the Expiry Date for this item.");
    const quantity = Number(item.qty), price = Number(item.price), discount = Number(item.discount || 0);
    if (sale && !found) return setMsg("Select an item from the list.");
    if (sale && found && lines.filter((l) => l.product_id === found.id).reduce((n, l) => n + l.quantity * l.factor, quantity * factor) > available) return setMsg(`Only ${fmt(available)} in this warehouse on the posting date.`);
    if (!item.name.trim() || !(quantity > 0) || !(price > 0) || discount < 0 || discount > quantity * price) return setMsg("Enter item name, quantity, price and a valid discount.");
    setLines([...lines, { product_id: found?.id ?? null, name: found?.name ?? item.name.trim(), quantity, price, sale_price: Number(item.sale || 0), discount, lot_no: item.lot.trim() || null, expiry_date: item.expiry || null, unit_id: unit?.unit_id ?? null, unit: unit?.units_of_measure.name ?? "", factor }]);
    setItem(blank);
    setMsg("");
    itemRef.current?.focus();
  };

  const subtotal = lines.reduce((s, l) => s + l.quantity * l.price - l.discount, 0);
  const discount = Math.round((percent ? (subtotal * Number(head.discount || 0)) / 100 : Number(head.discount || 0)) * 100) / 100;
  const total = subtotal - discount;
  const cashAccount = accounts.find((a) => a.kind === "cash");
  const banks = accounts.filter((a) => a.kind === "bank");
  const bankTotal = pays.reduce((s, p) => s + Number(p.amount || 0), 0);
  const paid = Number(cash || 0) + bankTotal;
  const due = total - paid;

  const save = async () => {
    if (!sup.name.trim() || !lines.length) return setMsg("Select a party and add at least one item.");
    if (!supplier && !sup.phone.trim()) return setMsg("Contact Number is required for a new party.");
    if (discount < 0 || discount > subtotal) return setMsg("Bill discount cannot exceed the subtotal.");
    if (Number(cash) < 0 || (Number(cash) > 0 && !cashAccount)) return setMsg("No cash account is available for this cash amount.");
    if (paid > total + 0.001) return setMsg("Paid amount cannot exceed the bill total.");
    setBusy(true);
    setMsg("");
    const party = sale ? { p_customer: supplier?.id ?? null } : { p_supplier: supplier?.id ?? null, p_supplier_inv: head.invoice };
    const { data, error } = await supabase.rpc(sale ? "save_sales_bill" : "save_purchase_bill", {
      p_company: companyId, p_warehouse: head.warehouse, ...party, p_notes: notes,
      p_party: { name: sup.name, phone: supplier?.phone ? "" : sup.phone, address: supplier?.address ? "" : sup.address },
      p_document_date: head.docDate, p_posting_date: head.postDate, p_lines: lines,
      p_discount: discount, p_payments: [{ account_id: cashAccount?.id ?? "", amount: cash }, ...pays].filter((p) => Number(p.amount) > 0).map((p) => ({ account_id: p.account_id, amount: Number(p.amount) })), p_key: key,
    });
    setBusy(false);
    if (error) return setMsg(error.message);
    toast(`${sale ? "Sale" : "Purchase"} Bill ${data} saved`);
    setNotes(""); setSaved((n) => n + 1); void findSuppliers();
    setSup({ name: "", phone: "", address: "" }); setLines([]); setPays([]); setCash(""); setItem(blank);
    setHead((h) => ({ ...h, invoice: "", discount: "" })); setKey(crypto.randomUUID());
    void findItems();
  };

  const num = (k: "price" | "sale" | "qty" | "discount", label: string) => (
    <label>{label}<input type="number" min="0" step="any" placeholder="0" value={item[k]} onChange={(e) => setItem({ ...item, [k]: e.target.value })} onKeyDown={(e) => e.key === "Enter" && addLine()} /></label>
  );
  const cashInput = <label>Cash Paid<input type="number" min="0" step="any" value={cash} onChange={(e) => setCash(e.target.value)} /></label>;
  const low = found && Number(found.reorder_level) > 0 && Number(found.stock) <= Number(found.reorder_level);

  const pieces = lines.reduce((n, l) => n + l.quantity * l.factor, 0);
  const itemTypes = new Set(lines.map((l) => l.name.toLowerCase())).size;
  const finalDue = Number(info?.outstanding ?? 0) + due;

  return (
    <div className="bill">
      <div className="left">
      <aside className="card items">
        <h2>Add Item</h2>
        <label className="wide">Scan Barcode<input value={scan} autoFocus placeholder="Scan or type, then Enter" onChange={(e) => setScan(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void onScan(); } }} /></label>
        <div className="wide"><Combo label="Item Name / SKU / Barcode" inputRef={itemRef} value={item.name} options={items.map((i) => ({ id: i.id, name: i.name, note: `Stock ${fmt(Number(i.stock))} ${i.unit_name}` }))}
          onType={(name) => setItem({ ...blank, name })} onPick={(o) => setItem({ ...blank, name: o.name })} /></div>
        {units.length > 1 && <label className="wide">Unit<select value={unit?.unit_id ?? ""} onChange={(e) => chooseUnit(e.target.value)}>{units.map((u) => <option key={u.unit_id} value={u.unit_id}>{u.units_of_measure.name}{u.is_base ? "" : ` (${fmt(Number(u.factor))})`}</option>)}</select></label>}
        {factor > 1 && <p className="wide">1 {unit?.units_of_measure.name} = {fmt(factor)} {units.find((u) => u.is_base)?.units_of_measure.name}{Number(item.price) > 0 ? ` · ${fmt(Number(item.price) / factor)} each` : ""}</p>}
        {num("price", sale ? "Selling Price" : "Purchase Price")}{!sale && num("sale", "Selling Price")}{num("qty", "Quantity")}{num("discount", "Item Discount (Rs)")}
        <label className="wide">In Stock<input disabled value={found ? `${fmt(available)} ${found.unit_name}` : item.name ? (sale ? "Not in list" : "New item") : ""} /></label>
        {low && <p className="warn wide">Low stock alert</p>}
        {!sale && <label>Lot / Batch No.<input maxLength={60} placeholder="Automatic" value={item.lot} onChange={(e) => setItem({ ...item, lot: e.target.value })} /></label>}
        {!sale && <label>Expiry Date{found?.track_expiry ? " *" : ""}<input type="date" value={item.expiry} onChange={(e) => setItem({ ...item, expiry: e.target.value })} onKeyDown={(e) => e.key === "Enter" && addLine()} /></label>}
        {nextLot && <p className="wide"><b>Next Lot:</b> {nextLot}</p>}
        <button type="button" className="primary wide" onClick={addLine}>Add to Cart</button>
      </aside>
      {sale && (
        <aside className="card info">
          <h2>Customer Information</h2>
          {([["First Visit", supplier && info ? ago(info.first_visit, info.today) : "—"], ["Last Visit", info ? ago(info.last_visit, info.today) : "—"], ["Total Invoices", info?.invoices ?? 0], ["Total Sales", fmt(Number(info?.sales ?? 0))], ["Credit Limit", Number(info?.credit_limit) ? fmt(Number(info?.credit_limit)) : "No limit"], ["Old Outstanding", fmt(Number(info?.outstanding ?? 0))], ["Final Outstanding", fmt(finalDue)]] as const).map(([l, v]) => <p className="line" key={l}><span>{l}</span><b>{v}</b></p>)}
          {!!Number(info?.credit_limit) && finalDue > Number(info?.credit_limit) && <p className="warn">Credit limit exceeded</p>}
        </aside>
      )}
      </div>

      <section className="card party">
        <Combo label={`${partyWord} Name *`} value={sup.name} options={suppliers.map((s) => ({ id: s.id, name: s.name, note: fmt(Number(s.balance)) }))}
          onType={(name) => setSup({ name, phone: "", address: "" })} onPick={(o) => setSup({ name: o.name, phone: "", address: "" })} />
        <label>Contact Number<input value={supplier?.phone || sup.phone} disabled={!!supplier?.phone} onChange={(e) => setSup({ ...sup, phone: e.target.value })} /></label>
        <label>Address<input value={supplier?.address || sup.address} disabled={!!supplier?.address} onChange={(e) => setSup({ ...sup, address: e.target.value })} /></label>
        <label>Current Balance<input disabled value={supplier ? fmt(Number(supplier.balance)) : "New party"} /></label>
        <label>Warehouse<select value={head.warehouse} onChange={(e) => setHead({ ...head, warehouse: e.target.value })}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
        {!sale && <label>Supplier Invoice No.<input value={head.invoice} onChange={(e) => setHead({ ...head, invoice: e.target.value })} /></label>}
        <label>Document Date<input type="date" max={today()} value={head.docDate} onChange={(e) => setHead({ ...head, docDate: e.target.value })} /></label>
        <label>Posting Date<input type="date" max={today()} value={head.postDate} onChange={(e) => setHead({ ...head, postDate: e.target.value })} /></label>
      </section>

      <section className="card cart">
        <table>
          <thead><tr><th>#</th><th>Item Name</th><th>Qty</th><th>{sale ? "Selling Price" : "Purchase Price"}</th><th>Discount</th><th>Amount</th><th></th></tr></thead>
          <tbody>
            {lines.map((l, n) => (
              <tr key={n}><td>{n + 1}</td><td>{l.name}{l.expiry_date && <small>{l.lot_no ?? "Auto lot"} · {fmtDate(l.expiry_date)}</small>}</td><td>{fmt(l.quantity)} {l.unit}</td><td>{fmt(l.price)}</td><td>{fmt(l.discount)}</td><td>{fmt(l.quantity * l.price - l.discount)}</td>
                <td><button type="button" aria-label="Remove" onClick={() => setLines(lines.filter((_, i) => i !== n))}>✕</button></td></tr>
            ))}
            {!lines.length && <tr><td colSpan={7}>Cart is empty.</td></tr>}
          </tbody>
        </table>
        <label className="notes">
          <span className="line">Remarks / Notes<span>Item Types: <b>{itemTypes}</b> · Total Pcs: <b>{fmt(pieces)}</b></span></span>
          <textarea rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </section>

      <section className="card pay">
        <div>
          <p className="line"><span>Subtotal</span><b>{fmt(subtotal)}</b></p>
          <label>Bill Discount
            <span className="joined">
              <input type="number" min="0" step="any" value={head.discount} onChange={(e) => setHead({ ...head, discount: e.target.value })} />
              <button type="button" className={percent ? "" : "on"} onClick={() => setPercent(false)}>Rs</button>
              <button type="button" className={percent ? "on" : ""} onClick={() => setPercent(true)}>%</button>
            </span>
          </label>
          <p className="line total"><span>Net Total</span><b>{fmt(total)}</b></p>
        </div>
        <div>
          {cashInput}
          <label>Bank Paid<input disabled value={bankTotal ? fmt(bankTotal) : "0"} /></label>
          <button type="button" className="textlink" onClick={() => setSplit(true)}>Split Payment / Add Bank</button>
        </div>
        <div>
          <p className="line"><span>Net Paid</span><b>{fmt(paid)}</b></p>
          <p className={due > 0 ? "line total owe" : "line total"}><span>Remaining</span><b>{due > 0 ? (sale ? `${fmt(due)} Dr` : `${fmt(-due)} Cr`) : "0"}</b></p>
        </div>
        <div className="save">
          <BusyButton type="button" className="primary" busy={busy} onClick={save}>Save & Post {sale ? "Sale" : "Purchase"} Bill</BusyButton>
        </div>
      </section>

      {split && (
        <div className="modal" role="dialog" aria-modal="true">
          <form onSubmit={(e) => { e.preventDefault(); setSplit(false); }}>
            <h2>Split Payment</h2>
            {cashInput}
            {pays.map((p, n) => (
              <div className="bar" key={n}>
                <select aria-label="Bank account" value={p.account_id} onChange={(e) => setPays(pays.map((x, i) => (i === n ? { ...x, account_id: e.target.value } : x)))}>
                  <option value="">Select bank account</option>
                  {banks.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <input aria-label="Bank amount" type="number" min="0" step="any" placeholder="0" disabled={!p.account_id} value={p.amount} onChange={(e) => setPays(pays.map((x, i) => (i === n ? { ...x, amount: e.target.value } : x)))} />
                <button type="button" aria-label="Remove bank" onClick={() => setPays(pays.filter((_, i) => i !== n))}>✕</button>
              </div>
            ))}
            <div className="bar">
              <button type="button" className="chip" disabled={!banks.length || pays.some((p) => !p.account_id)} onClick={() => setPays([...pays, { account_id: "", amount: "" }])}>+ Add Bank</button>
              <span>Paid {fmt(paid)} of {fmt(total)}</span>
              <button className="primary">Done</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
