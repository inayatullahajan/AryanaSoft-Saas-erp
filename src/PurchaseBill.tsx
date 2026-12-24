import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { BusyButton, toast } from "./ui";

type Supplier = { id: string; name: string; phone: string | null; address: string | null; balance: number };
type Item = { id: string; name: string; purchase_price: number; sale_price: number; stock: number; reorder_level: number; unit_name: string };
type Line = { product_id: string | null; name: string; quantity: number; price: number; sale_price: number; discount: number };
type Pay = { account_id: string; amount: string };
const today = () => new Date().toISOString().slice(0, 10);
const blank = { name: "", price: "", sale: "", qty: "1", discount: "" };
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

export default function PurchaseBill({ companyId }: { companyId: string }) {
  const [sup, setSup] = useState({ name: "", phone: "", address: "" });
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [accounts, setAccounts] = useState<{ id: string; name: string; kind: string }[]>([]);
  const [head, setHead] = useState({ warehouse: "", invoice: "", docDate: today(), postDate: today(), discount: "" });
  const [item, setItem] = useState(blank);
  const [lines, setLines] = useState<Line[]>([]);
  const [pays, setPays] = useState<Pay[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());

  const supplier = suppliers.find((s) => same(s.name, sup.name));
  const found = items.find((i) => same(i.name, item.name));

  const findSuppliers = useCallback(async () => {
    const { data } = await supabase.rpc("list_parties", { p_company: companyId, p_role: "supplier", p_search: sup.name.trim(), p_status: "active", p_limit: 20 });
    setSuppliers((data as Supplier[] | null) ?? []);
  }, [companyId, sup.name]);
  const findItems = useCallback(async () => {
    const { data } = await supabase.rpc("list_products", { p_company: companyId, p_search: item.name.trim(), p_status: "active", p_limit: 20 });
    setItems((data as Item[] | null) ?? []);
  }, [companyId, item.name]);
  useEffect(() => { const t = setTimeout(findSuppliers, 250); return () => clearTimeout(t); }, [findSuppliers]);
  useEffect(() => { const t = setTimeout(findItems, 250); return () => clearTimeout(t); }, [findItems]);
  useEffect(() => {
    void supabase.from("warehouses").select("id,name").eq("company_id", companyId).eq("is_active", true).order("name").then(({ data }) => {
      setWarehouses(data ?? []);
      setHead((h) => ({ ...h, warehouse: h.warehouse || (data?.[0]?.id ?? "") }));
    });
    void supabase.from("cash_bank_accounts").select("id,name,kind").eq("company_id", companyId).eq("is_active", true).order("name").then(({ data }) => setAccounts(data ?? []));
  }, [companyId]);
  useEffect(() => {
    if (found) setItem((i) => ({ ...i, price: String(Number(found.purchase_price) || ""), sale: String(Number(found.sale_price) || "") }));
  }, [found?.id]);

  const addLine = () => {
    const quantity = Number(item.qty), price = Number(item.price), discount = Number(item.discount || 0);
    if (!item.name.trim() || !(quantity > 0) || !(price > 0) || discount < 0 || discount > quantity * price) return setMsg("Enter item name, quantity, purchase price and a valid discount.");
    setLines([...lines, { product_id: found?.id ?? null, name: found?.name ?? item.name.trim(), quantity, price, sale_price: Number(item.sale || 0), discount }]);
    setItem(blank);
    setMsg("");
  };

  const subtotal = lines.reduce((s, l) => s + l.quantity * l.price - l.discount, 0);
  const total = subtotal - Number(head.discount || 0);
  const paid = pays.reduce((s, p) => s + Number(p.amount || 0), 0);

  const save = async () => {
    if (!sup.name.trim() || !lines.length) return setMsg("Select a supplier and add at least one item.");
    if (!supplier && !sup.phone.trim()) return setMsg("Contact Number is required for a new supplier.");
    if (paid > total + 0.001) return setMsg("Paid amount cannot exceed the bill total.");
    setBusy(true);
    setMsg("");
    const { data, error } = await supabase.rpc("save_purchase_bill", {
      p_company: companyId, p_warehouse: head.warehouse, p_supplier: supplier?.id ?? null,
      p_party: { name: sup.name, phone: supplier?.phone ? "" : sup.phone, address: supplier?.address ? "" : sup.address },
      p_supplier_inv: head.invoice, p_document_date: head.docDate, p_posting_date: head.postDate, p_lines: lines,
      p_discount: Number(head.discount || 0), p_payments: pays.filter((p) => Number(p.amount) > 0).map((p) => ({ account_id: p.account_id, amount: Number(p.amount) })), p_key: key,
    });
    setBusy(false);
    if (error) return setMsg(error.message);
    toast(`Purchase Bill ${data} saved`);
    setSup({ name: "", phone: "", address: "" }); setLines([]); setPays([]); setItem(blank);
    setHead((h) => ({ ...h, invoice: "", discount: "" })); setKey(crypto.randomUUID());
    void findItems();
  };

  return (
    <>
      <div className="card">
        <h2>Purchase Bill</h2>
        <div className="fields">
          <label>Supplier Name *<input list="suppliers" value={sup.name} onChange={(e) => setSup({ name: e.target.value, phone: "", address: "" })} /></label>
          <label>Contact Number<input value={supplier?.phone || sup.phone} disabled={!!supplier?.phone} onChange={(e) => setSup({ ...sup, phone: e.target.value })} /></label>
          <label>Address<input value={supplier?.address || sup.address} disabled={!!supplier?.address} onChange={(e) => setSup({ ...sup, address: e.target.value })} /></label>
          <label>Current Balance<input disabled value={supplier ? fmt(Number(supplier.balance)) : "New supplier"} /></label>
          <label>Warehouse<select value={head.warehouse} onChange={(e) => setHead({ ...head, warehouse: e.target.value })}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          <label>Supplier Invoice No.<input value={head.invoice} onChange={(e) => setHead({ ...head, invoice: e.target.value })} /></label>
          <label>Document Date<input type="date" value={head.docDate} onChange={(e) => setHead({ ...head, docDate: e.target.value })} /></label>
          <label>Posting Date<input type="date" value={head.postDate} onChange={(e) => setHead({ ...head, postDate: e.target.value })} /></label>
        </div>
        <datalist id="suppliers">{suppliers.map((s) => <option key={s.id} value={s.name} />)}</datalist>
      </div>

      <div className="card">
        <div className="fields">
          <label>Item Name<input list="items" value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} /></label>
          {([["price", "Purchase Price"], ["sale", "Selling Price"], ["qty", "Quantity"], ["discount", "Item Discount"]] as const).map(([k, label]) => (
            <label key={k}>{label}<input type="number" min="0" step="any" value={item[k]} onChange={(e) => setItem({ ...item, [k]: e.target.value })} /></label>
          ))}
          <label>In Stock<input disabled value={found ? `${fmt(Number(found.stock))} ${found.unit_name}` : item.name ? "New item" : ""} /></label>
          <button type="button" className="primary" onClick={addLine}>Add to Cart</button>
        </div>
        {found && Number(found.reorder_level) > 0 && Number(found.stock) <= Number(found.reorder_level) && <p className="warn">Low stock alert</p>}
        <datalist id="items">{items.map((i) => <option key={i.id} value={i.name} />)}</datalist>
        <div className="scroll">
          <table>
            <thead><tr><th>Item Name</th><th>Quantity</th><th>Purchase Price</th><th>Discount</th><th>Amount</th><th></th></tr></thead>
            <tbody>
              {lines.map((l, n) => (
                <tr key={n}><td>{l.name}</td><td>{fmt(l.quantity)}</td><td>{fmt(l.price)}</td><td>{fmt(l.discount)}</td><td>{fmt(l.quantity * l.price - l.discount)}</td>
                  <td><button type="button" aria-label="Remove" onClick={() => setLines(lines.filter((_, i) => i !== n))}>✕</button></td></tr>
              ))}
              {!lines.length && <tr><td colSpan={6}>Cart is empty.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>Payment</h2>
        {pays.map((p, n) => (
          <div className="bar" key={n}>
            <select aria-label="Cash or bank account" value={p.account_id} onChange={(e) => setPays(pays.map((x, i) => (i === n ? { ...x, account_id: e.target.value } : x)))}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.kind})</option>)}
            </select>
            <input aria-label="Paid amount" type="number" min="0" step="any" placeholder="Amount" value={p.amount} onChange={(e) => setPays(pays.map((x, i) => (i === n ? { ...x, amount: e.target.value } : x)))} />
            <button type="button" aria-label="Remove payment" onClick={() => setPays(pays.filter((_, i) => i !== n))}>✕</button>
          </div>
        ))}
        <button type="button" className="chip" disabled={!accounts.length} onClick={() => setPays([...pays, { account_id: accounts[0]?.id ?? "", amount: "" }])}>+ Add Payment</button>
        <div className="summary">
          <span>Subtotal</span><b>{fmt(subtotal)}</b>
          <span>Bill Discount</span><input aria-label="Bill discount" type="number" min="0" step="any" value={head.discount} onChange={(e) => setHead({ ...head, discount: e.target.value })} />
          <span>Total (before tax)</span><b>{fmt(total)}</b>
          <span>Paid</span><b>{fmt(paid)}</b>
          <span>Payable to Supplier</span><b>{fmt(total - paid)}</b>
        </div>
        {msg && <p role="alert">{msg}</p>}
        <BusyButton type="button" className="primary" busy={busy} onClick={save}>Save & Post Bill</BusyButton>
      </div>
    </>
  );
}
