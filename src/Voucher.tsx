import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { notify } from "./ui";
import { fmtDate, money } from "./format";
import { fmtTime } from "./DateTime";
import "./ledger.css";

type Data = { company: string; ref: string; kind: string; status: string; document_date: string; posting_date: string; entered_at: string; party: string | null; phone: string | null; address: string | null; notes: string | null; discount: number; total: number | null; items: { name: string; unit: string | null; qty: number; price: number | null; discount: number | null; warehouse: string | null }[]; payments: { ref: string; account: string | null; amount: number }[] };

/** One view and print layout for every entry. Use: const { open, viewer } = useVoucher(companyId). */
export function useVoucher(companyId: string) {
  const [voucher, setVoucher] = useState<{ data: Data; print: boolean } | null>(null);
  /** key = entry id or its reference number */
  const open = async (key: string, print = false) => {
    let id = key;
    if (!/^[0-9a-f-]{36}$/i.test(key)) {
      const found = await supabase.from("transactions").select("id").eq("company_id", companyId).eq("transaction_number", key).limit(1).single();
      if (found.error) return notify("Entry not found.");
      id = found.data.id as string;
    }
    const { data, error } = await supabase.rpc("voucher_detail", { p_txn: id });
    if (error || !data) return notify(error?.message ?? "Entry not found.");
    setVoucher({ data: data as Data, print });
  };
  useEffect(() => { if (voucher?.print) window.print(); }, [voucher]);
  return { open, viewer: voucher ? <View v={voucher.data} onClose={() => setVoucher(null)} /> : null };
}

function View({ v, onClose }: { v: Data; onClose: () => void }) {
  const priced = v.items.some((i) => i.price !== null);
  const paid = v.payments.reduce((s, p) => s + Number(p.amount), 0);
  const bill = v.kind === "sales_invoice" || v.kind === "purchase_invoice";
  return (
    <div className="modal voucher" role="dialog" aria-modal="true">
      <div className="sheet">
        <div className="vhead">
          <div><h2>{v.company}</h2><b className="kind">{v.kind.replace(/_/g, " ")}</b></div>
          <div className="vmeta"><b>{v.ref}</b><span>Date {fmtDate(v.posting_date)}</span><span>Document {fmtDate(v.document_date)}</span><span>Entered {fmtDate(v.entered_at)} {fmtTime(v.entered_at)}</span>{v.status !== "posted" && <b className="warn">{v.status}</b>}</div>
        </div>
        {v.party && <p><b>{v.party}</b><br />{v.phone} {v.address}</p>}
        {v.items.length > 0 && (
          <table>
            <thead><tr><th>#</th><th>Item</th><th>Warehouse</th><th>Quantity</th>{priced && <><th>Price</th><th>Discount</th><th>Amount</th></>}</tr></thead>
            <tbody>{v.items.map((i, n) => (
              <tr key={n}><td>{n + 1}</td><td>{i.name}</td><td>{i.warehouse}</td><td>{money(i.qty)} {i.unit}</td>
                {priced && <><td>{money(Number(i.price))}</td><td>{money(Number(i.discount))}</td><td>{money(Number(i.qty) * Number(i.price) - Number(i.discount))}</td></>}</tr>
            ))}</tbody>
          </table>
        )}
        {v.total !== null && (
          <div className="summary">
            {Number(v.discount) > 0 && <><span>Bill Discount</span><b>{money(v.discount)}</b></>}
            <span>{bill ? "Total" : "Amount"}</span><b>{money(v.total)}</b>
            {bill && <>{v.payments.map((p) => <span className="pair" key={p.ref}><span>Paid · {p.account}</span><b>{money(p.amount)}</b></span>)}<span>Balance on this bill</span><b>{money(Number(v.total) - paid)}</b></>}
          </div>
        )}
        {v.notes && <p>Remarks: {v.notes}</p>}
        <div className="bar noprint"><button className="primary" onClick={() => window.print()}>Print</button><button className="chip" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
