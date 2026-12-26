import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { BusyButton, notify, toast } from "./ui";
import { money } from "./format";

export type ItemUnit = { unit_id: string; factor: number; sale_price: number | null; is_base: boolean; units_of_measure: { name: string } };

export async function loadUnits(productId: string): Promise<ItemUnit[]> {
  const { data, error } = await supabase.from("product_units").select("unit_id,factor,sale_price,is_base,units_of_measure(name)").eq("product_id", productId).order("factor");
  if (error) notify(error.message);
  return (data ?? []) as unknown as ItemUnit[];
}

export default function Units({ companyId, product, onClose }: { companyId: string; product: { id: string; name: string }; onClose: () => void }) {
  const [rows, setRows] = useState<ItemUnit[]>([]);
  const [names, setNames] = useState<{ id: string; name: string }[]>([]);
  const [name, setName] = useState("");
  const [factor, setFactor] = useState("");
  const [price, setPrice] = useState("");
  const [code, setCode] = useState("");
  const [basePrice, setBasePrice] = useState(0);
  const saveBase = async () => {
    const { error } = await supabase.from("products").update({ sale_price: basePrice }).eq("id", product.id).select("id").single();
    if (error) notify(error.message); else toast("Price saved");
  };
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setRows(await loadUnits(product.id));
    const { data } = await supabase.from("units_of_measure").select("id,name").eq("company_id", companyId).eq("is_active", true).order("name");
    setNames(data ?? []);
    const p = await supabase.from("products").select("sale_price").eq("id", product.id).single();
    setBasePrice(Number(p.data?.sale_price ?? 0));
  }, [companyId, product.id]);
  useEffect(() => { void load(); }, [load]);
  const base = rows.find((r) => r.is_base)?.units_of_measure.name ?? "base unit";

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = name.trim();
    if (!label || !(Number(factor) > 0)) return notify("Enter the unit name and how many base units it contains.");
    setBusy(true);
    let unit = names.find((u) => u.name.toLowerCase() === label.toLowerCase())?.id;
    if (!unit) {
      const made = await supabase.from("units_of_measure").insert({ company_id: companyId, name: label, code: label.toUpperCase().slice(0, 12) }).select("id").single();
      if (made.error) { setBusy(false); return notify(made.error.message); }
      unit = made.data.id as string;
    }
    const existing = rows.find((r) => r.unit_id === unit);
    if (existing?.is_base) { setBusy(false); return notify("The base unit cannot be changed."); }
    if (price && Number(price) <= basePrice && Number(factor) > 1 && !window.confirm(`${factor} ${base} would sell for ${price}, but one ${base} sells for ${basePrice}. Save anyway?`)) { setBusy(false); return; }
    const values = { factor: Number(factor), sale_price: price ? Number(price) : null, barcode: code.trim() || null };
    const { error } = existing
      ? await supabase.from("product_units").update(values).eq("product_id", product.id).eq("unit_id", unit).select("id").single()
      : await supabase.from("product_units").insert({ ...values, company_id: companyId, product_id: product.id, unit_id: unit });
    setBusy(false);
    if (error) return notify(error.message);
    setName(""); setFactor(""); setPrice(""); setCode(""); toast("Unit saved"); void load();
  };

  return (
    <div className="modal" role="dialog" aria-modal="true">
      <form onSubmit={save}>
        <h2>Units: {product.name}</h2>
        <div className="scroll wide"><table>
          <thead><tr><th>Unit</th><th>Contains</th><th>Selling Price</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.unit_id} onClick={() => { if (!r.is_base) { setName(r.units_of_measure.name); setFactor(String(Number(r.factor))); setPrice(r.sale_price === null ? "" : String(Number(r.sale_price))); } }}>
              <td>{r.units_of_measure.name}</td><td>{r.is_base ? "Base unit" : `${money(r.factor)} ${base}`}</td><td>{r.sale_price === null ? "Automatic" : money(r.sale_price)}</td>
            </tr>
          ))}</tbody>
        </table></div>
        <label>Selling Price of one {base}<span className="bar"><input type="number" min="0" step="any" value={basePrice || ""} onChange={(e) => setBasePrice(Number(e.target.value))} /><button type="button" className="chip" onClick={saveBase}>Save Price</button></span></label>
        <label>Unit Name<input list="unit-names" value={name} placeholder="Carton" onChange={(e) => setName(e.target.value)} /></label>
        <datalist id="unit-names">{names.map((u) => <option key={u.id} value={u.name} />)}</datalist>
        <label>Contains how many {base}<input type="number" min="0" step="any" value={factor} onChange={(e) => setFactor(e.target.value)} /></label>
        <label>Selling Price of this unit<input type="number" min="0" step="any" value={price} placeholder="Automatic" onChange={(e) => setPrice(e.target.value)} /></label>
        {Number(price) > 0 && Number(factor) > 0 && <p className="wide">Price per {base}: {money(Number(price) / Number(factor))}</p>}
        <label>Barcode of this unit<input value={code} placeholder="Optional" onChange={(e) => setCode(e.target.value)} /></label>
        <div className="bar"><BusyButton className="primary" busy={busy}>Save Unit</BusyButton><button type="button" onClick={onClose}>Close</button></div>
      </form>
    </div>
  );
}
