import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { fmtDate } from "./format";

/** Entry time (when saved in the system, UTC) for references or ids. */
export function useEntryTimes(companyId: string, keys: (string | null)[]) {
  const [times, setTimes] = useState<Record<string, string>>({});
  const list = keys.filter(Boolean).join(",");
  useEffect(() => {
    if (!list) return;
    void supabase.rpc("entry_times", { p_company: companyId, p_keys: list.split(",") }).then(({ data }) => {
      setTimes(Object.fromEntries(((data ?? []) as { key: string; entered_at: string }[]).map((r) => [r.key, r.entered_at])));
    });
  }, [companyId, list]);
  return times;
}
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).toLowerCase();

/** The one date cell for every table: date on top, time centred below. */
export function DateTime({ date, at }: { date: string | null; at?: string }) {
  return <span className="dt"><span>{fmtDate(date)}</span>{at && <small>{fmtTime(at)}</small>}</span>;
}
