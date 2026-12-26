import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { imageUrls } from "./images";
import { money } from "./format";

export type Opening = { warehouse: string; quantity: string; cost: string; date: string; lot: string; expiry: string };
export const noOpening = (): Opening => ({ warehouse: "", quantity: "", cost: "", date: new Date().toISOString().slice(0, 10), lot: "", expiry: "" });

/** Brand, picture and opening stock inside the Add / Edit Item form. */
export function ItemExtras({ companyId, productId, brand, setBrand, setFile, opening, setOpening, locked }: {
  companyId: string; productId?: string; brand: string; setBrand: (v: string) => void; setFile: (f: File | null) => void;
  opening: Opening; setOpening: (o: Opening) => void; locked: boolean;
}) {
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [preview, setPreview] = useState("");
  const [existing, setExisting] = useState("");

  useEffect(() => {
    void supabase.from("warehouses").select("id,name").eq("company_id", companyId).eq("is_active", true).eq("kind", "normal").order("name").then(({ data }) => setWarehouses(data ?? []));
    void supabase.from("products").select("brand").eq("company_id", companyId).not("brand", "is", null).limit(500).then(({ data }) => setBrands([...new Set((data ?? []).map((d) => d.brand as string))]));
  }, [companyId]);
  useEffect(() => {
    if (!productId) return;
    void supabase.from("products").select("brand,image_path").eq("id", productId).single().then(async ({ data }) => {
      if (!data) return;
      setBrand(data.brand ?? "");
      if (data.image_path) setPreview((await imageUrls([data.image_path]))[data.image_path] ?? "");
    });
    void supabase.from("inventory_movements").select("quantity,reason").eq("product_id", productId).eq("reason", "opening_stock")
      .then(({ data }) => setExisting(data?.length ? money(data.reduce((s, m) => s + Number(m.quantity), 0)) : ""));
  }, [productId]);

  const set = (k: keyof Opening, v: string) => setOpening({ ...opening, [k]: v });
  return (
    <>
      <label>Brand<input list="brands" value={brand} maxLength={60} onChange={(e) => setBrand(e.target.value)} /></label>
      <datalist id="brands">{brands.map((b) => <option key={b} value={b} />)}</datalist>
      <label>Item Picture
        <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f) setPreview(URL.createObjectURL(f)); }} />
        {preview && <img className="preview" src={preview} alt="Item" />}
      </label>
      <fieldset disabled={locked}>
        <legend>Opening Stock</legend>
        {locked ? <small>{existing ? `Opening stock: ${existing}. ` : ""}Locked because this item already has stock transactions.</small> : (
          <div className="fields">
            <label>Warehouse<select value={opening.warehouse || warehouses[0]?.id || ""} onChange={(e) => set("warehouse", e.target.value)}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
            <label>Quantity<input type="number" min="0" step="any" placeholder="0" value={opening.quantity} onChange={(e) => set("quantity", e.target.value)} /></label>
            <label>Unit Cost<input type="number" min="0" step="any" placeholder="Purchase Price" value={opening.cost} onChange={(e) => set("cost", e.target.value)} /></label>
            <label>Entry Date<input type="date" max={new Date().toISOString().slice(0, 10)} value={opening.date} onChange={(e) => set("date", e.target.value)} /></label>
            <label>Lot / Batch No.<input value={opening.lot} placeholder="Automatic" onChange={(e) => set("lot", e.target.value)} /></label>
            <label>Expiry Date<input type="date" value={opening.expiry} onChange={(e) => set("expiry", e.target.value)} /></label>
          </div>
        )}
      </fieldset>
    </>
  );
}

export async function saveOpening(companyId: string, productId: string, o: Opening, fallbackCost: number): Promise<string | null> {
  if (!(Number(o.quantity) > 0)) return null;
  let warehouse = o.warehouse;
  if (!warehouse) warehouse = (await supabase.from("warehouses").select("id").eq("company_id", companyId).eq("is_active", true).eq("kind", "normal").order("name").limit(1).single()).data?.id ?? "";
  const { error } = await supabase.rpc("add_opening_stock", { p_product: productId, p_warehouse: warehouse, p_quantity: Number(o.quantity), p_unit_cost: Number(o.cost || fallbackCost), p_date: o.date, p_lot: o.lot || null, p_expiry: o.expiry || null });
  return error?.message ?? null;
}
