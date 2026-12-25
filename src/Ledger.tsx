import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { Combo } from "./Combo";
import { notify } from "./ui";
import { drcr, fmtDate, money } from "./format";
import { DateTime, fmtTime, useEntryTimes } from "./DateTime";
import "./ledger.css";

export type PartyRef = { id: string; name: string; phone: string | null };
type Row = { posting_date: string; transaction_id: string | null; ref: string | null; kind: string; remarks: string | null; debit: number; credit: number; balance: number };
type Voucher = { company: string; ref: string; kind: string; status: string; document_date: string; posting_date: string; entered_at: string; party: string | null; phone: string | null; notes: string | null; bill_discount: number; items: { name: string; qty: number; price: number; discount: number }[]; journal: { ref: string; account: string; debit: number; credit: number }[] };
const today = () => new Date().toISOString().slice(0, 10);
const label = (k: string) => k.replace(/_/g, " ");
const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
function range(chip: string): [string, string] {
  const n = new Date(), y = n.getUTCFullYear(), m = n.getUTCMonth();
  if (chip === "Today") return [today(), today()];
  if (chip === "This Month") return [day(y, m, 1), today()];
  if (chip === "Last Month") return [day(y, m - 1, 1), day(y, m, 0)];
  if (chip === "This Year") return [day(y, 0, 1), today()];
  return ["1900-01-01", today()];
}

export default function Ledger({ companyId, initial }: { companyId: string; initial: PartyRef | null }) {
  const [party, setParty] = useState(initial);
  const [text, setText] = useState(initial?.name ?? "");
  const [options, setOptions] = useState<PartyRef[]>([]);
  const [chip, setChip] = useState("All Time");
  const [[from, to], setDates] = useState(range("All Time"));
  const [rows, setRows] = useState<Row[]>([]);
  const [voucher, setVoucher] = useState<{ data: Voucher; print: boolean } | null>(null);

  useEffect(() => {
    const t = setTimeout(async () => {
      const q = text.trim().replace(/[%_,()]/g, "");
      if (!q) return setOptions([]);
      const { data } = await supabase.from("parties").select("id,name,phone").eq("company_id", companyId).is("deleted_at", null).ilike("name", `%${q}%`).order("name").limit(10);
      setOptions(data ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [companyId, text]);

  useEffect(() => {
    setRows([]);
    if (!party || !from || !to) return;
    let live = true;
    void supabase.rpc("party_statement", { p_company: companyId, p_party: party.id, p_from: from, p_to: to }).then(({ data, error }) => {
      if (!live) return;
      if (error) notify(error.message); else setRows(data as Row[]);
    });
    return () => { live = false; };
  }, [companyId, party, from, to]);

  const open = async (id: string, print: boolean) => {
    const { data, error } = await supabase.rpc("voucher_detail", { p_txn: id });
    if (error || !data) return notify(error?.message ?? "Entry not found.");
    setVoucher({ data: data as Voucher, print });
  };
  useEffect(() => { if (voucher?.print) window.print(); }, [voucher]);

  const times = useEntryTimes(companyId, rows.map((r) => r.ref));
  const entries = rows.filter((r) => r.transaction_id);
  const opening = Number(rows.find((r) => !r.transaction_id)?.balance ?? 0);
  const debit = entries.reduce((s, r) => s + Number(r.debit), 0);
  const credit = entries.reduce((s, r) => s + Number(r.credit), 0);

  const exportCsv = () => {
    const safe = (v: unknown) => `"${String(v ?? "").replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    const data = [["Date", "Type", "Reference", "Remarks", "Debit", "Credit", "Balance"], ...rows.map((r) => [fmtDate(r.posting_date), label(r.kind), r.ref ?? "", r.remarks ?? "", r.debit, r.credit, r.balance])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + data.map((r) => r.map(safe).join(",")).join("\n")], { type: "text/csv" }));
    a.download = `statement-${party?.name}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <div className="card statement">
        <h2>Statement of Account{party ? `: ${party.name}` : ""}</h2>
        <div className="bar noprint">
          <div className="search"><Combo label="Search Party" value={text} options={options.map((o) => ({ id: o.id, name: o.name, note: o.phone ?? "" }))}
            onType={setText} onPick={(o) => { setText(o.name); setParty({ id: o.id, name: o.name, phone: o.note ?? null }); }} /></div>
          {["Today", "This Month", "Last Month", "This Year", "All Time"].map((c) => (
            <button key={c} className={c === chip ? "chip on" : "chip"} onClick={() => { setChip(c); setDates(range(c)); }}>{c}</button>
          ))}
          <label>From <input type="date" max={today()} value={from} onChange={(e) => { setChip(""); setDates([e.target.value, to]); }} /></label>
          <label>To <input type="date" max={today()} value={to} onChange={(e) => { setChip(""); setDates([from, e.target.value]); }} /></label>
          <button className="chip" disabled={!rows.length} onClick={exportCsv}>Export (CSV)</button>
          <button className="chip" disabled={!rows.length} onClick={() => { setVoucher(null); window.print(); }}>Print Statement</button>
        </div>
        {!party ? <p>Search and select a party to open the statement.</p> : (
          <>
            <div className="grid totals">
              {[["Opening Balance", drcr(opening)], ["Total Debit", money(debit)], ["Total Credit", money(credit)], ["Closing Balance", drcr(opening + debit - credit)]].map(([t, v]) => <div className="card" key={t}>{t}<strong className="big">{v}</strong></div>)}
            </div>
            <div className="scroll">
              <table>
                <thead><tr><th>Date</th><th>Type / Ref</th><th>Remarks</th><th className="num">Debit</th><th className="num">Credit</th><th className="num">Balance</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.transaction_id ?? i}>
                      <td><DateTime date={r.posting_date} at={r.ref ? times[r.ref] : undefined} /></td>
                      <td>{r.transaction_id ? (
                        <><button className="link" onClick={() => open(r.transaction_id!, false)}><span className="ref"><span>{label(r.kind)}</span><small>{r.ref}</small></span></button>
                          <button className="mini noprint" aria-label={`Print ${r.ref}`} onClick={() => open(r.transaction_id!, true)}>🖨</button></>
                      ) : "Balance brought forward"}</td>
                      <td className="wrap-text">{r.remarks}</td>
                      <td className="num">{Number(r.debit) ? money(r.debit) : "—"}</td>
                      <td className="num">{Number(r.credit) ? money(r.credit) : "—"}</td>
                      <td className="num">{drcr(r.balance)}</td>
                    </tr>
                  ))}
                  <tr className="closing"><td>{fmtDate(to)}</td><td>Closing Balance</td><td></td><td className="num">{money(debit)}</td><td className="num">{money(credit)}</td><td className="num">{drcr(opening + debit - credit)}</td></tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      {voucher && <VoucherView v={voucher.data} onClose={() => setVoucher(null)} />}
    </>
  );
}

function VoucherView({ v, onClose }: { v: Voucher; onClose: () => void }) {
  return (
    <div className="modal voucher" role="dialog" aria-modal="true">
      <div className="sheet">
        <h2>{v.company}</h2>
        <p><b>{label(v.kind)} {v.ref}</b> · {v.status}<br />Posting Date {fmtDate(v.posting_date)} · Document Date {fmtDate(v.document_date)} · Entered {fmtDate(v.entered_at)} {fmtTime(v.entered_at)}<br />{v.party} {v.phone}</p>
        {v.items.length > 0 && (
          <table><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Discount</th><th>Amount</th></tr></thead>
            <tbody>{v.items.map((i, n) => <tr key={n}><td>{i.name}</td><td>{money(i.qty)}</td><td>{money(i.price)}</td><td>{money(i.discount)}</td><td>{money(i.qty * i.price - i.discount)}</td></tr>)}</tbody></table>
        )}
        {Number(v.bill_discount) > 0 && <p>Bill Discount: {money(v.bill_discount)}</p>}
        {v.notes && <p>Remarks: {v.notes}</p>}
        <h3>Journal Entry</h3>
        <table><thead><tr><th>Ref</th><th>Account</th><th>Debit</th><th>Credit</th></tr></thead>
          <tbody>{v.journal.map((j, n) => <tr key={n}><td>{j.ref}</td><td>{j.account}</td><td>{money(j.debit)}</td><td>{money(j.credit)}</td></tr>)}</tbody></table>
        <div className="bar noprint"><button className="primary" onClick={() => window.print()}>Print</button><button onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
