import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { BusyButton, notify, toast } from "./ui";
import { Combo, type ComboOption } from "./Combo";
import { DateTime, fmtTime, useEntryTimes } from "./DateTime";
import { useVoucher } from "./Voucher";
import { drcr, fmtDate, money } from "./format";
import "./parties.css";
import "./returns.css";

type Line = { line_id: string; product_name: string; unit_code: string; bill_quantity: number; returned_quantity: number; remaining_quantity: number; unit_price: number; line: Record<string, number | null> };
type Bill = { id: string; ref: string; date: string; entered_at: string; party: string; phone: string | null; discount: number; total: number; due: number; balance: number; lines: Line[] };
type Hist = { id: string; ref: string; posting_date: string; party: string; bill_ref: string; total: number; refund: number; reason: string };
type Recent = { id: string; ref: string; posting_date: string; entered_at: string; party: string; phone: string | null; quantity: number; returned: number };
const today = () => new Date().toISOString().slice(0, 10);
/** Value per unit after item discount and this line's share of the bill discount (preview only; the server decides). */
const net = (l: Line) => {
  const x = l.line;
  const value = x.taxable_amount != null ? Number(x.taxable_amount) + Number(x.tax_amount ?? 0) : Number(x.quantity) * Number(x.unit_price) - Number(x.line_discount ?? 0) - Number(x.header_discount_share ?? 0);
  return value / Number(x.quantity);
};

export default function Returns({ companyId, kind }: { companyId: string; kind: "sale" | "purchase" }) {
  const sale = kind === "sale";
  const [tab, setTab] = useState("New Return");
  const [text, setText] = useState("");
  const [bill, setBill] = useState<Bill | null>(null);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [bad, setBad] = useState<Record<string, string>>({});
  const [recent, setRecent] = useState<Recent[]>([]);
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [creditNote, setCreditNote] = useState("");
  const [deduction, setDeduction] = useState("");
  const [percent, setPercent] = useState(false);
  const [cash, setCash] = useState("");
  const [bankAmount, setBankAmount] = useState("");
  const [bankId, setBankId] = useState("");
  const [accounts, setAccounts] = useState<{ id: string; name: string; kind: string }[]>([]);
  const [history, setHistory] = useState<Hist[]>([]);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const { open, viewer } = useVoucher(companyId);
  const times = useEntryTimes(companyId, history.map((h) => h.id));

  useEffect(() => {
    void supabase.from("cash_bank_accounts").select("id,name,kind").eq("company_id", companyId).eq("is_active", true).order("name").then(({ data }) => setAccounts(data ?? []));
  }, [companyId]);
  const loadRecent = useCallback(async () => {
    const { data, error } = await supabase.rpc("recent_bills", { p_company: companyId, p_type: kind, p_search: text.trim() });
    if (error) notify(error.message); else setRecent(data as Recent[]);
  }, [companyId, kind, text]);
  useEffect(() => { const t = setTimeout(loadRecent, 250); return () => clearTimeout(t); }, [loadRecent]);
  const options: ComboOption[] = recent.map((b) => ({ id: b.id, name: `${b.ref} · ${b.party}`, note: fmtDate(b.posting_date) }));
  const loadHistory = useCallback(async () => {
    const { data, error } = await supabase.rpc("list_returns", { p_company: companyId, p_type: kind, p_offset: page * 25 });
    if (error) notify(error.message); else setHistory(data as Hist[]);
  }, [companyId, kind, page]);
  useEffect(() => { void loadHistory(); }, [loadHistory]);

  const reset = () => { setQty({}); setBad({}); setReason(""); setNote(""); setCreditNote(""); setDeduction(""); setPercent(false); setCash(""); setBankAmount(""); setBankId(""); setKey(crypto.randomUUID()); };
  const load = async (id: string) => {
    reset();
    const { data, error } = await supabase.rpc("return_bill", { p_bill: id });
    if (error) return notify(error.message);
    setBill(data as Bill);
    setDate(today());
  };

  const chosen = bill?.lines.filter((l) => Number(qty[l.line_id]) > 0) ?? [];
  const goods = chosen.reduce((s, l) => s + net(l) * Number(qty[l.line_id]), 0);
  const cut = Math.round((percent ? (goods * Number(deduction || 0)) / 100 : Number(deduction || 0)) * 100) / 100;
  const value = goods - cut;
  const refund = Number(cash || bankAmount || 0);
  const cashAccount = accounts.find((a) => a.kind === "cash");
  const banks = accounts.filter((a) => a.kind === "bank");
  const before = Number(bill?.balance ?? 0);
  const after = sale ? before - value + refund : before + value - refund;
  const paid = bill ? Number(bill.total) - Number(bill.due) : 0;

  const save = async () => {
    if (!bill || !chosen.length) return notify("Enter a return quantity for at least one item.");
    if (chosen.some((l) => Number(qty[l.line_id]) > Number(l.remaining_quantity))) return notify("Return quantity is more than what remains on the bill.");
    if (!reason.trim()) return notify("Enter the reason for the return.");
    if (date < bill.date) return notify("Return date cannot be before the bill date.");
    if (cut < 0 || cut > goods) return notify("Deduction is not valid.");
    if (Number(bankAmount) > 0 && !bankId) return notify("Select the bank account.");
    if (Number(cash) > 0 && !cashAccount) return notify("No cash account is available.");
    if (sale && chosen.some((l) => Number(bad[l.line_id] || 0) > Number(qty[l.line_id]))) return notify("Damaged quantity cannot be more than the return quantity.");
    if (refund > value + 0.01) return notify("Refund cannot be more than the return value.");
    if (!window.confirm(`Post this return of ${money(value)}? Posted entries cannot be edited.`)) return;
    setBusy(true);
    const lines = chosen.map((l) => ({ line_id: l.line_id, quantity: Number(qty[l.line_id]), ...(sale && Number(bad[l.line_id]) > 0 ? { damaged_quantity: Number(bad[l.line_id]) } : {}) }));
    const { data, error } = await supabase.rpc("save_return", {
      p_type: kind, p_bill: bill.id, p_date: date, p_lines: lines, p_reason: reason, p_credit_note: creditNote || null, p_deduction: cut,
      p_refunds: refund > 0 ? [{ account_id: Number(cash) > 0 ? cashAccount!.id : bankId, amount: refund }] : [], p_notes: note || null, p_key: key,
    });
    setBusy(false);
    if (error) return notify(error.message);
    toast(`Return ${data} saved`); setBill(null); setText(""); reset(); void loadHistory(); void loadRecent();
  };

  return (
    <div className="tabbed">
      <div className="tabs" role="tablist">{["New Return", "Return History"].map((t) => <button key={t} role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{t}</button>)}</div>

      {tab === "New Return" && !bill && (
        <>
          <div className="find"><Combo label="Search Bill (number, name or phone)" value={text} options={options} onType={setText} onPick={(o) => void load(o.id)} /></div>
          <div className="card"><h2>Latest Bills</h2><div className="scroll"><table>
            <thead><tr><th>Date and Time</th><th>Bill No.</th><th>{sale ? "Customer" : "Supplier"}</th><th>Quantity</th><th>Returned</th><th>Remaining</th></tr></thead>
            <tbody>
              {recent.map((b) => (
                <tr key={b.id} className="pick" onClick={() => void load(b.id)}>
                  <td><DateTime date={b.posting_date} at={b.entered_at} /></td><td><button className="link">{b.ref}</button></td><td>{b.party}<small>{b.phone}</small></td>
                  <td>{money(b.quantity)}</td><td>{money(b.returned)}</td><td>{money(Number(b.quantity) - Number(b.returned))}</td>
                </tr>
              ))}
              {!recent.length && <tr><td colSpan={6}>No bills found.</td></tr>}
            </tbody>
          </table></div></div>
        </>
      )}

      {tab === "New Return" && bill && (
        <div className="stack">
          <button type="button" className="chip back" onClick={() => { setBill(null); setText(""); reset(); }}>← Back to Bills</button>
          <section className="card info2">
            {([["Bill No.", <button className="link" onClick={() => open(bill.id)}>{bill.ref}</button>], ["Date and Time", `${fmtDate(bill.date)} ${fmtTime(bill.entered_at)}`], [sale ? "Customer" : "Supplier", bill.party], ["Phone", bill.phone ?? "—"],
              ["Bill Discount", money(bill.discount)], ["Bill Total", money(bill.total)], ["Paid", money(paid)], ["Unpaid", money(bill.due)]] as const).map(([l, v]) => <div key={l}><small>{l}</small><b>{v}</b></div>)}
          </section>

          <section className="card"><div className="scroll"><table>
            <thead><tr><th>Item Name</th><th>Quantity</th><th>Returned</th><th>Rate</th><th>Net Rate</th><th>Return Qty</th>{sale && <th>Damaged Qty</th>}<th>Amount</th></tr></thead>
            <tbody>
              {bill.lines.map((l) => (
                <tr key={l.line_id}>
                  <td>{l.product_name}<small>{l.unit_code}</small></td><td>{money(l.bill_quantity)}</td><td>{money(l.returned_quantity)}</td><td>{money(l.unit_price)}</td><td>{money(net(l))}</td>
                  <td><input aria-label={`Return quantity of ${l.product_name}`} type="number" min="0" max={l.remaining_quantity} step="any" placeholder="0" disabled={!Number(l.remaining_quantity)} value={qty[l.line_id] ?? ""} onChange={(e) => setQty({ ...qty, [l.line_id]: e.target.value })} />
                    <small className="red">Remaining {money(Number(l.remaining_quantity) - Number(qty[l.line_id] || 0))}</small></td>
                  {sale && <td><input aria-label={`Damaged quantity of ${l.product_name}`} type="number" min="0" step="any" placeholder="0" disabled={!(Number(qty[l.line_id]) > 0)} value={bad[l.line_id] ?? ""} onChange={(e) => setBad({ ...bad, [l.line_id]: e.target.value })} />
                    <small className="red">{Number(bad[l.line_id]) > 0 ? `Good ${money(Number(qty[l.line_id]) - Number(bad[l.line_id]))}` : ""}</small></td>}
                  <td>{money(net(l) * Number(qty[l.line_id] || 0))}</td>
                </tr>
              ))}
            </tbody>
          </table></div></section>

          <section className="card">
            <div className="fields">
              <label>Return Date<input type="date" min={bill.date} max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
              <label>Reason *<input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /></label>
              {!sale && <label>Supplier Credit Note No.<input value={creditNote} onChange={(e) => setCreditNote(e.target.value)} /></label>}
              <label>Remarks<input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></label>
              <label>Deduction
                <span className="attach"><input type="number" min="0" step="any" placeholder="0" value={deduction} onChange={(e) => setDeduction(e.target.value)} />
                  <select aria-label="Deduction type" value={percent ? "%" : "Rs"} onChange={(e) => setPercent(e.target.value === "%")}><option>Rs</option><option>%</option></select></span>
              </label>
              <label>{sale ? "Cash Refund" : "Cash Received"}<input type="number" min="0" step="any" placeholder="0" disabled={!!bankAmount} value={cash} onChange={(e) => setCash(e.target.value)} /></label>
              <label>{sale ? "Bank Refund" : "Bank Received"}<input type="number" min="0" step="any" placeholder="0" disabled={!!cash} value={bankAmount} onChange={(e) => { setBankAmount(e.target.value); if (!e.target.value) setBankId(""); }} /></label>
              {!!bankAmount && <label>Bank Account *<select value={bankId} onChange={(e) => setBankId(e.target.value)}><option value="">Select bank</option>{banks.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
            </div>
            <div className="totals6">
              {([["Goods Value", money(goods)], ["Deduction", money(cut)], ["Return Value", money(value)], ["Refund", money(refund)], ["Balance Before", drcr(before)], ["Balance After", drcr(after)]] as const).map(([l, v]) => <div key={l}><small>{l}</small><b>{v}</b></div>)}
            </div>
            <BusyButton type="button" className="primary wide-save" busy={busy} disabled={!chosen.length} onClick={save}>Save & Post Return</BusyButton>
          </section>
        </div>
      )}

      {tab === "Return History" && (
        <div className="card">
          <div className="scroll"><table>
            <thead><tr><th>Date</th><th>Return No.</th><th>Bill No.</th><th>{sale ? "Customer" : "Supplier"}</th><th>Value</th><th>Refund</th><th>Reason</th><th></th></tr></thead>
            <tbody>
              {history.slice(0, 25).map((h) => (
                <tr key={h.id}><td><DateTime date={h.posting_date} at={times[h.id]} /></td><td><button className="link" onClick={() => open(h.id)}>{h.ref}</button></td><td>{h.bill_ref}</td><td>{h.party}</td><td>{money(h.total)}</td><td>{money(h.refund)}</td><td>{h.reason}</td>
                  <td><button aria-label={`Print ${h.ref}`} onClick={() => open(h.id, true)}>🖨</button></td></tr>
              ))}
              {!history.length && <tr><td colSpan={8}>No returns yet.</td></tr>}
            </tbody>
          </table></div>
          <div className="bar"><button className="chip" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1}</span><button className="chip" disabled={history.length <= 25} onClick={() => setPage(page + 1)}>Next</button></div>
        </div>
      )}
      {viewer}
    </div>
  );
}
