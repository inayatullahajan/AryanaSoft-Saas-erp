import { useState } from "react";
import { supabase } from "./supabase";
import { DATE_FORMATS, fmtDate, getDateFormat, setDateFormat } from "./format";
import { notify, toast } from "./ui";

export default function Settings({ companyId }: { companyId: string }) {
  const [value, setValue] = useState(getDateFormat());
  const change = async (f: string) => {
    const { error } = await supabase.rpc("set_date_format", { p_company: companyId, p_format: f });
    if (error) return notify(error.message);
    setDateFormat(f); setValue(f); toast("Date format saved");
  };
  return (
    <div className="card">
      <h2>Settings</h2>
      <div className="fields">
        <label>Date Format (all modules)<select value={value} onChange={(e) => change(e.target.value)}>{DATE_FORMATS.map((f) => <option key={f}>{f}</option>)}</select></label>
        <p>Today: {fmtDate(new Date().toISOString())}</p>
      </div>
    </div>
  );
}
