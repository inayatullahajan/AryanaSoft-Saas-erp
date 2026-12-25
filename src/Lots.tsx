import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { notify } from "./ui";
import { fmtDate, money } from "./format";

export type Lot = { product_id: string; product_name: string; warehouse_id: string; warehouse_name: string; lot_no: string; expiry_date: string | null; quantity: number; days_left: number | null };
const today = () => new Date().toISOString().slice(0, 10);
const status = (d: number | null) => (d === null ? "No expiry" : d < 0 ? "Expired" : d <= 30 ? "Expiring soon" : "Good");

export default function Lots({ companyId }: { companyId: string }) {
  const [rows, setRows] = useState<Lot[]>([]);
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  useEffect(() => {
    void supabase.rpc("lot_stock", { p_company: companyId, p_product: null, p_date: today() }).then(({ data, error }) => {
      if (error) notify(error.message); else setRows(data as Lot[]);
    });
  }, [companyId]);
  const shown = rows.filter((r) => (filter === "All" || status(r.days_left) === filter) && `${r.product_name} ${r.lot_no}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <>
      <div className="bar">
        <input aria-label="Search item or lot" placeholder="Search item or lot number" value={search} onChange={(e) => setSearch(e.target.value)} />
        {["All", "Expiring soon", "Expired", "Good"].map((f) => <button key={f} className={f === filter ? "chip on" : "chip"} onClick={() => setFilter(f)}>{f}</button>)}
      </div>
      <div className="scroll"><table>
        <thead><tr><th>Item Name</th><th>Lot / Batch No.</th><th>Warehouse</th><th>Quantity</th><th>Expiry Date</th><th>Days Left</th><th>Status</th></tr></thead>
        <tbody>
          {shown.map((r) => (
            <tr key={`${r.product_id}${r.warehouse_id}${r.lot_no}${r.expiry_date}`} className={r.days_left !== null && r.days_left <= 30 ? "off" : ""}>
              <td>{r.product_name}</td><td>{r.lot_no}</td><td>{r.warehouse_name}</td><td>{money(r.quantity)}</td><td>{fmtDate(r.expiry_date)}</td><td>{r.days_left ?? "—"}</td><td>{status(r.days_left)}</td>
            </tr>
          ))}
          {!shown.length && <tr><td colSpan={7}>No lots found. Turn on Expiry Date Tracking for an item to see its lots.</td></tr>}
        </tbody>
      </table></div>
    </>
  );
}
