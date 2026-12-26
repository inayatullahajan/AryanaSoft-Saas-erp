import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { BusyButton, toast, notify } from "./ui";
import { ProductLedger } from "./Stock";
import { RowMenu } from "./RowMenu";
import { ItemExtras, noOpening, saveOpening } from "./ItemExtras";
import { imageUrls, uploadImage } from "./images";
import Units from "./Units";
import Labels from "./Labels";
import { fmtDate } from "./format";
import "./parties.css";

type Product = { id: string; code: string; name: string; sku: string | null; barcode: string | null; category_id: string | null; category_name: string | null; base_unit_id: string; unit_name: string; purchase_price: number; sale_price: number; reorder_level: number; is_active: boolean; track_serial: boolean; track_expiry: boolean; stock: number; total: number };
type Option = { id: string; name: string };
const SIZE = 25;

export default function Products({ companyId, initialStatus }: { companyId: string; initialStatus: string }) {
  const [rows, setRows] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [page, setPage] = useState(0);
  const setMsg = notify;
  const [edit, setEdit] = useState<Partial<Product> | null>(null);

  const [ledger, setLedger] = useState<Product | null>(null);
  const [extra, setExtra] = useState<Record<string, { brand: string | null; url?: string }>>({});
  useEffect(() => {
    if (!rows.length) return;
    void supabase.from("products").select("id,brand,image_path").in("id", rows.map((r) => r.id)).then(async ({ data }) => {
      const urls = await imageUrls((data ?? []).flatMap((d) => (d.image_path ? [d.image_path as string] : [])));
      setExtra(Object.fromEntries((data ?? []).map((d) => [d.id, { brand: d.brand, url: d.image_path ? urls[d.image_path] : undefined }])));
    });
  }, [rows]);
  const [labels, setLabels] = useState<Product | null>(null);
  const [stats, setStats] = useState<Record<string, { value: number | null; closing: number; last_sale: string | null }>>({});
  useEffect(() => {
    const day = new Date().toISOString().slice(0, 10);
    void supabase.rpc("inventory_report", { p_company: companyId, p_from: day, p_to: day }).then(({ data }) =>
      setStats(Object.fromEntries(((data ?? []) as { product_id: string; value: number | null; closing: number; last_sale: string | null }[]).map((r) => [r.product_id, r]))));
  }, [companyId, rows]);
  const [units, setUnits] = useState<Product | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("list_products", { p_company: companyId, p_search: search.trim(), p_status: status, p_limit: SIZE, p_offset: page * SIZE });
    if (error) setMsg(error.message); else setRows(data as Product[]);
  }, [companyId, search, status, page]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const remove = async (p: Product) => {
    if (!window.confirm(`Delete ${p.name}?`)) return;
    const { error } = await supabase.rpc("delete_product", { p_product: p.id });
    setMsg(error ? error.message : "");
    if (!error) { toast("Deleted"); void load(); }
  };
  const total = rows[0]?.total ?? 0;

  if (ledger) return <ProductLedger companyId={companyId} product={ledger} onBack={() => setLedger(null)} />;

  return (
    <div className="card">
      <div className="bar">
        <input aria-label="Search" placeholder="Search name, SKU or barcode" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} />
        {["all", "active", "inactive", "low"].map((s) => (
          <button key={s} className={s === status ? "chip on" : "chip"} onClick={() => { setStatus(s); setPage(0); }}>{s === "low" ? "low stock" : s}</button>
        ))}
        <button className="primary" onClick={() => setEdit({ is_active: true })}>+ Add Product</button>
      </div>
      <div className="scroll">
        <table>
          <thead><tr><th>Product Name</th><th>SKU / Barcode</th><th>Category</th><th>Stock on Hand</th><th>Purchase Price</th><th>Selling Price</th><th>Average Cost</th><th>Stock Value</th><th>Last Sale</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={p.is_active ? "" : "off"}>
                <td>{extra[p.id]?.url ? <img className="thumb" src={extra[p.id]!.url} alt="" /> : <span className="thumb" />}<button className="link" onClick={() => setLedger(p)}>{p.name}</button><small>{extra[p.id]?.brand ? `${extra[p.id]!.brand} · ` : ""}{p.code}{p.track_expiry ? " · Expiry tracked" : ""}</small></td>
                <td>{p.sku ?? "—"}<small>{p.barcode}</small></td>
                <td>{p.category_name ?? "—"}</td>
                <td>{Number(p.stock).toLocaleString()} {p.unit_name}{Number(p.reorder_level) > 0 && Number(p.stock) <= Number(p.reorder_level) && <small className="warn">Low stock</small>}</td>
                <td>{Number(p.purchase_price).toLocaleString()}</td>
                <td>{Number(p.sale_price).toLocaleString()}</td>
                <td>{stats[p.id]?.value != null && Number(stats[p.id]!.closing) > 0 ? (Number(stats[p.id]!.value) / Number(stats[p.id]!.closing)).toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—"}</td>
                <td>{stats[p.id]?.value != null ? Number(stats[p.id]!.value).toLocaleString() : "—"}</td>
                <td>{fmtDate(stats[p.id]?.last_sale)}</td>
                <td>{p.is_active ? "Active" : "Inactive"}</td>
                <td><RowMenu actions={[{ label: "Edit", onClick: () => setEdit(p) }, { label: "Units", onClick: () => setUnits(p) }, { label: "Barcode Labels", onClick: () => setLabels(p) }, { label: "Delete", onClick: () => remove(p), danger: true }]} /></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={11}>No records found.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="bar">
        <span>{total} records</span>
        <button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
        <button disabled={(page + 1) * SIZE >= total} onClick={() => setPage(page + 1)}>Next</button>
      </div>
      {labels && <Labels item={labels} onClose={() => setLabels(null)} />}
      {units && <Units companyId={companyId} product={units} onClose={() => setUnits(null)} />}
      {edit && <Form companyId={companyId} product={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); setMsg(""); toast("Saved"); void load(); }} />}
    </div>
  );
}

function Form({ companyId, product, onClose, onSaved }: { companyId: string; product: Partial<Product>; onClose: () => void; onSaved: () => void }) {
  const [categories, setCategories] = useState<Option[]>([]);
  const [units, setUnits] = useState<Option[]>([]);
  const [category, setCategory] = useState(product.category_id ?? "");
  const [unit, setUnit] = useState(product.base_unit_id ?? "");
  const [newCategory, setNewCategory] = useState("");
  const setMsg = notify;
  const [busy, setBusy] = useState(false);

  const [locked, setLocked] = useState(!!product.id);
  const [savedId, setSavedId] = useState(product.id);
  const [brand, setBrand] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [opening, setOpening] = useState(noOpening);
  useEffect(() => {
    if (!product.id) return;
    void supabase.from("inventory_movements").select("id", { count: "exact", head: true }).eq("product_id", product.id)
      .then(({ count, error }) => setLocked(!!error || (count ?? 0) > 0));
  }, [product.id]);

  useEffect(() => {
    void (async () => {
      const [c, u] = await Promise.all([
        supabase.from("product_categories").select("id,name").eq("company_id", companyId).eq("is_active", true).order("name"),
        supabase.from("units_of_measure").select("id,name").eq("company_id", companyId).eq("is_active", true).order("name"),
      ]);
      setCategories(c.data ?? []); setUnits(u.data ?? []);
      setUnit((v) => v || (u.data?.find((x) => ["unit", "piece", "pcs"].includes(x.name.toLowerCase()))?.id ?? ""));
    })();
  }, [companyId]);

  const addCategory = async () => {
    if (!newCategory.trim()) return;
    const { data, error } = await supabase.from("product_categories").insert({ company_id: companyId, name: newCategory.trim() }).select("id,name").single();
    if (error) return setMsg(error.message);
    setCategories((c) => [...c, data]); setCategory(data.id); setNewCategory("");
  };

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const values = {
      brand: brand.trim() || null, name: locked ? product.name ?? "" : text("name"), sku: text("sku") || null, barcode: text("barcode") || null, category_id: category || null,
      purchase_price: locked ? Number(product.purchase_price) : Number(text("purchase_price") || 0), sale_price: Number(text("sale_price") || 0), reorder_level: Number(text("reorder_level") || 0),
      is_active: text("status") === "active", track_serial: false, track_expiry: f.has("track_expiry"),
    };
    if (!values.name || !unit) return setMsg("Product Name and Unit of Measure are required.");
    setBusy(true);
    const { data, error } = savedId
      ? await supabase.from("products").update(values).eq("id", savedId).select("id,image_path").single()
      : await supabase.from("products").insert({ ...values, company_id: companyId, base_unit_id: unit }).select("id,image_path").single();
    if (error) { setBusy(false); return setMsg(error.message); }
    setSavedId(data.id); // a retry updates this item instead of adding it twice
    const problem = (file ? await uploadImage(companyId, data.id, file, data.image_path) : null)
      ?? (locked ? null : await saveOpening(companyId, data.id, opening, values.purchase_price));
    setBusy(false);
    if (problem) setMsg(`Item saved, but: ${problem}`); else onSaved();
  };

  const number = (name: "purchase_price" | "sale_price" | "reorder_level", label: string) => (
    <label>{label}<input name={name} disabled={locked && name === "purchase_price"} type="number" min="0" step="any" defaultValue={product[name] || ""} /></label>
  );

  return (
    <div className="modal" role="dialog" aria-modal="true">
      <form onSubmit={save}>
        <h2>{product.id ? "Edit Product" : "New Product"}</h2>
        <label>Product Name *<input name="name" required disabled={locked} defaultValue={product.name ?? ""} /></label>
        {locked && <small>Product Name and Purchase Price are locked after the first transaction. Purchase Price updates from Purchase Bills.</small>}
        <label>Stock Keeping Unit (SKU)<input name="sku" defaultValue={product.sku ?? ""} /></label>
        <label>Barcode<input name="barcode" defaultValue={product.barcode ?? ""} /></label>
        <label>Product Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Uncategorised</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <div className="bar"><input aria-label="New category name" placeholder="New category" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} /><button type="button" className="chip" onClick={addCategory}>Add Category</button></div>
        <label>Unit of Measure *
          <select value={unit} disabled={!!product.id} onChange={(e) => setUnit(e.target.value)}>
            <option value="">Select the smallest unit (Piece / Unit)</option>
            {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
        {number("purchase_price", "Purchase Price")}
        {number("sale_price", "Selling Price")}
        {number("reorder_level", "Reorder Level (Low Stock Alert)")}
        <ItemExtras companyId={companyId} productId={product.id} brand={brand} setBrand={setBrand} setFile={setFile} opening={opening} setOpening={setOpening} locked={locked} />
        <label>Product Status<select name="status" defaultValue={product.is_active === false ? "inactive" : "active"}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
        <label className="check"><input type="checkbox" name="track_expiry" defaultChecked={product.track_expiry} />Expiry Date Tracking</label>
        <div className="bar"><BusyButton className="primary" busy={busy}>Save Product</BusyButton><button type="button" onClick={onClose}>Cancel</button></div>
      </form>
    </div>
  );
}
