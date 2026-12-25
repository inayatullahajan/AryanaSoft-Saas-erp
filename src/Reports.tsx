import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { notify } from "./ui";
import { fmtDate, money } from "./format";

type Row = { product_id: string; name: string; unit: string | null; opening: number; qty_in: number; qty_out: number; closing: number; value: number | null; reorder_level: number; last_sale: string | null };
type Check = { check_name: string; passed: boolean; detail: string };
const today = () => new Date().toISOString().slice(0, 10);
const TABS = ["Stock Valuation", "Stock Movement", "Low Stock", "Slow Moving (90 days)", "System Health"];

export default function Reports({ companyId }: { companyId: string }) {
  const [tab, setTab] = useState(TABS[0]!);
  const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today());
  const [rows, setRows] = useState<Row[]>([]);
  const [checks, setChecks] = useState<Check[]>([]);

  useEffect(() => {
    if (!from || !to) return;
    let live = true;
    void supabase.rpc("inventory_report", { p_company: companyId, p_from: from, p_to: to }).then(({ data, error }) => { if (error) notify(error.message); else if (live) setRows(data as Row[]); });
    return () => { live = false; };
  }, [companyId, from, to]);
  useEffect(() => {
    if (tab !== "System Health") return;
    void supabase.rpc("system_health", { p_company: companyId }).then(({ data, error }) => { if (error) notify(error.message); else setChecks(data as Check[]); });
  }, [companyId, tab]);

  const value = (r: Row) => (r.value === null ? "Hidden" : money(r.value));
  const old = new Date(Date.parse(to || today()) - 90 * 86400000).toISOString().slice(0, 10);
  const views: Record<string, { head: string[]; data: Row[]; cells: (r: Row) => (string | number)[] }> = {
    "Stock Valuation": { head: ["Item Name", "Quantity", "Unit", "Average Cost", "Stock Value"], data: rows.filter((r) => Number(r.closing) !== 0), cells: (r) => [r.name, money(r.closing), r.unit ?? "", r.value === null ? "Hidden" : money(Number(r.value) / Number(r.closing)), value(r)] },
    "Stock Movement": { head: ["Item Name", "Opening", "Stock In", "Stock Out", "Closing"], data: rows, cells: (r) => [r.name, money(r.opening), money(r.qty_in), money(r.qty_out), money(r.closing)] },
    "Low Stock": { head: ["Item Name", "In Stock", "Reorder Level", "Shortage"], data: rows.filter((r) => Number(r.reorder_level) > 0 && Number(r.closing) <= Number(r.reorder_level)), cells: (r) => [r.name, money(r.closing), money(r.reorder_level), money(Number(r.reorder_level) - Number(r.closing))] },
    "Slow Moving (90 days)": { head: ["Item Name", "In Stock", "Stock Value", "Last Sale"], data: rows.filter((r) => Number(r.closing) > 0 && (!r.last_sale || r.last_sale < old)), cells: (r) => [r.name, money(r.closing), value(r), r.last_sale ? fmtDate(r.last_sale) : "Never sold"] },
  };
  const view = views[tab];
  const total = view?.data.reduce((s, r) => s + Number(r.value ?? 0), 0) ?? 0;

  const exportCsv = () => {
    if (!view) return;
    const safe = (v: string | number) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + [view.head, ...view.data.map(view.cells)].map((r) => r.map(safe).join(",")).join("\n")], { type: "text/csv" }));
    a.download = `${tab}-${to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <div className="bar">{TABS.map((t) => <button key={t} className={t === tab ? "chip on" : "chip"} onClick={() => setTab(t)}>{t}</button>)}</div>
      {view ? (
        <>
          <div className="bar">
            {tab === "Stock Movement" && <label>From <input type="date" max={to} value={from} onChange={(e) => setFrom(e.target.value)} /></label>}
            <label>{tab === "Stock Movement" ? "To" : "As of"} <input type="date" max={today()} value={to} onChange={(e) => setTo(e.target.value)} /></label>
            <button className="chip" onClick={exportCsv}>Export (CSV)</button>
            <button className="chip" onClick={() => window.print()}>Print / PDF</button>
          </div>
          <div className="scroll"><table>
            <thead><tr>{view.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {view.data.map((r) => <tr key={r.product_id}>{view.cells(r).map((c, i) => <td key={i}>{c}</td>)}</tr>)}
              {tab === "Stock Valuation" && view.data[0]?.value !== null && <tr className="closing"><td colSpan={4}>Total Stock Value</td><td>{money(total)}</td></tr>}
              {!view.data.length && <tr><td colSpan={view.head.length}>No records.</td></tr>}
            </tbody>
          </table></div>
        </>
      ) : (
        <div className="scroll"><table>
          <thead><tr><th>Accounting Check</th><th>Result</th><th>Detail</th></tr></thead>
          <tbody>{checks.map((c) => <tr key={c.check_name} className={c.passed ? "" : "off"}><td>{c.check_name}</td><td>{c.passed ? "✓ Passed" : "✗ Failed"}</td><td>{c.detail}</td></tr>)}</tbody>
        </table></div>
      )}
    </>
  );
}
