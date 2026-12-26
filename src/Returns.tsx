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
type Pay = { account_id: string; amount: string };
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
  const [options, setOptions] = useState<ComboOption[]>([]);
  const [bill, setBill] = useState<Bill | null>(null);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [bad, setBad] = useState<Record<string, boolean>>({});
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [creditNote, setCreditNote] = useState("");
  const [deduction, setDeduction] = useState("");
  const [percent, setPercent] = useState(false);
  const [pays, setPays] = useState<Pay[]>([]);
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
  useEffect(() => {
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc("search_bills", { p_company: companyId, p_type: kind, p_search: text.trim() });
      if (error) return notify(error.message);
      setOptions((data as { id: string; ref: string; party: string; posting_date: string; total: number }[]).map((b) => ({ id: b.id, name: `${b.ref} · ${b.party}`, note: `${fmtDate(b.posting_date)} · ${money(b.total)}` })));
    }, 250);
    return () => clearTimeout(t);
  }, [companyId, kind, text]);
  const loadHistory = useCallback(async () => {
    const { data, error } = await supabase.rpc("list_returns", { p_company: companyId, p_type: kind, p_offset: page * 25 });
    if (error) notify(error.message); else setHistory(data as Hist[]);
  }, [companyId, kind, page]);
  useEffect(() => { void loadHistory(); }, [loadHistory]);

  const reset = () => { setQty({}); setBad({}); setReason(""); setNote(""); setCreditNote(""); setDeduction(""); setPays([]); setKey(crypto.randomUUID()); };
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
  const refund = pays.reduce((s, p) => s + Number(p.amount || 0), 0);
  const before = Number(bill?.balance ?? 0);
  const after = sale ? before - value + refund : before + value - refund;
  const paid = bill ? Number(bill.total) - Number(bill.due) : 0;

  const save = async () => {
    if (!bill || !chosen.length) return notify("Enter a return quantity for at least one item.");
    if (chosen.some((l) => Number(qty[l.line_id]) > Number(l.remaining_quantity))) return notify("Return quantity is more than what remains on the bill.");
    if (!reason.trim()) return notify("Enter the reason for the return.");
    if (date < bill.date) return notify("Return date cannot be before the bill date.");
    if (cut < 0 || cut > goods) return notify("Deduction is not valid.");
    if (pays.some((p) => Number(p.amount) > 0 && !p.account_id)) return notify("Select the cash or bank account.");
    if (refund > value + 0.01) return notify("Refund cannot be more than the return value.");
    if (!window.confirm(`Post this return of ${money(value)}? Posted entries cannot be edited.`)) return;
    setBusy(true);
    const lines = chosen.map((l) => ({ line_id: l.line_id, quantity: Number(qty[l.line_id]), ...(sale && bad[l.line_id] ? { damaged_quantity: Number(qty[l.line_id]) } : {}) }));
    const { data, error } = await supabase.rpc("save_return", {
      p_type: kind, p_bill: bill.id, p_date: date, p_lines: lines, p_reason: reason, p_credit_note: creditNote || null, p_deduction: cut,
      p_refunds: pays.filter((p) => Number(p.amount) > 0).map((p) => ({ account_id: p.account_id, amount: Number(p.amount) })), p_notes: note || null, p_key: key,
    });
    setBusy(false);
    if (error) return notify(error.message);
    toast(`Return ${data} saved`); setBill(null); setText(""); reset(); void loadHistory();
  };

  return (
    <div className="tabbed">
      <div className="pagehead"><h1>{sale ? "Sale" : "Purchase"} Return</h1></div>
      <div className="tabs" role="tablist">{["New Return", "Return History"].map((t) => <button key={t} role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{t}</button>)}</div>

      {tab === "New Return" ? (
        <div className="ret">
          <aside className="card">
            <Combo label="Original Bill (number, name or phone)" value={text} options={options} onType={setText} onPick={(o) => { setText(o.name); void load(o.id); }} />
            {bill && (
              <div className="facts">
                <p><span>Bill</span><button className="link" onClick={() => open(bill.id)}>{bill.ref}</button></p>
                <p><span>Date and Time</span><b>{fmtDate(bill.date)} {fmtTime(bill.entered_at)}</b></p>
                <p><span>{sale ? "Customer" : "Supplier"}</span><b>{bill.party}</b></p>
                <p><span>Phone</span><b>{bill.phone ?? "—"}</b></p>
                <p><span>Bill Discount</span><b>{money(bill.discount)}</b></p>
                <p><span>Bill Total</span><b>{money(bill.total)}</b></p>
                <p><span>Paid / Adjusted</span><b>{money(paid)}</b></p>
                <p><span>Unpaid on Bill</span><b>{money(bill.due)}</b></p>
              </div>
            )}
          </aside>
          <div className="right-side">
            <section className="card"><div className="scroll"><table>
              <thead><tr><th>Item Name</th><th>Sold / Bought</th><th>Already Returned</th><th>Remaining</th><th>Rate</th><th>Net Rate</th><th>Return Qty</th>{sale && <th>Damaged</th>}<th>Amount</th></tr></thead>
              <tbody>
                {bill?.lines.map((l) => (
                  <tr key={l.line_id}>
                    <td>{l.product_name}<small>{l.unit_code}</small></td><td>{money(l.bill_quantity)}</td><td>{money(l.returned_quantity)}</td><td>{money(l.remaining_quantity)}</td>
                    <td>{money(l.unit_price)}</td><td>{money(net(l))}</td>
                    <td><input aria-label={`Return quantity of ${l.product_name}`} type="number" min="0" max={l.remaining_quantity} step="any" placeholder="0" disabled={!Number(l.remaining_quantity)} value={qty[l.line_id] ?? ""} onChange={(e) => setQty({ ...qty, [l.line_id]: e.target.value })} /></td>
                    {sale && <td><input aria-label="Send to damaged stock" type="checkbox" checked={!!bad[l.line_id]} onChange={(e) => setBad({ ...bad, [l.line_id]: e.target.checked })} /></td>}
                    <td>{money(net(l) * Number(qty[l.line_id] || 0))}</td>
                  </tr>
                ))}
                {!bill && <tr><td colSpan={9}>Search and select the original bill.</td></tr>}
              </tbody>
            </table></div></section>

            <section className="card pay3">
              <div>
                <label>Return Date<input type="date" min={bill?.date} max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
                <label>Reason *<input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /></label>
                {!sale && <label>Supplier Credit Note No.<input value={creditNote} onChange={(e) => setCreditNote(e.target.value)} /></label>}
                <label>Remarks<input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></label>
              </div>
              <div>
                <label>{sale ? "Deduction from customer" : "Deduction by supplier"}
                  <span className="bar"><input type="number" min="0" step="any" placeholder="0" value={deduction} onChange={(e) => setDeduction(e.target.value)} />
                    <button type="button" className={percent ? "chip" : "chip on"} onClick={() => setPercent(false)}>Rs</button><button type="button" className={percent ? "chip on" : "chip"} onClick={() => setPercent(true)}>%</button></span>
                </label>
                <b>{sale ? "Refund to customer" : "Refund received"}</b>
                {pays.map((p, n) => (
                  <div className="bar" key={n}>
                    <select aria-label="Cash or bank account" value={p.account_id} onChange={(e) => setPays(pays.map((x, i) => (i === n ? { ...x, account_id: e.target.value } : x)))}>
                      <option value="">Cash / Bank account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.kind})</option>)}
                    </select>
                    <input aria-label="Refund amount" type="number" min="0" step="any" placeholder="0" disabled={!p.account_id} value={p.amount} onChange={(e) => setPays(pays.map((x, i) => (i === n ? { ...x, amount: e.target.value } : x)))} />
                    <button type="button" aria-label="Remove" onClick={() => setPays(pays.filter((_, i) => i !== n))}>✕</button>
                  </div>
                ))}
                <button type="button" className="chip" onClick={() => setPays([...pays, { account_id: "", amount: "" }])}>+ Add Cash / Bank</button>
              </div>
              <div className="facts">
                <p><span>Goods Value</span><b>{money(goods)}</b></p>
                <p><span>Deduction</span><b>{money(cut)}</b></p>
                <p><span>Return Value</span><b>{money(value)}</b></p>
                <p><span>Refund</span><b>{money(refund)}</b></p>
                <p><span>Balance Before</span><b>{bill ? drcr(before) : "—"}</b></p>
                <p><span>Balance After</span><b>{bill ? drcr(after) : "—"}</b></p>
                <BusyButton type="button" className="primary" busy={busy} disabled={!chosen.length} onClick={save}>Save & Post Return</BusyButton>
              </div>
            </section>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="scroll"><table>
            <thead><tr><th>Date</th><th>Return No.</th><th>Original Bill</th><th>Party</th><th>Value</th><th>Refund</th><th>Reason</th><th></th></tr></thead>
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
