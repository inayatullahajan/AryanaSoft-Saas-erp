// One place for dates and balances: every module uses these.
export const DATE_FORMATS = ["DD-MMM-YYYY", "DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"];
let current = "DD-MMM-YYYY";
export const setDateFormat = (f: string) => { current = f; };
export const getDateFormat = () => current;
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y = "", m = "", d = ""] = iso.slice(0, 10).split("-");
  const mmm = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m) - 1] ?? m;
  return current.replace("YYYY", y).replace("MMM", mmm).replace("MM", m).replace("DD", d);
}
export const money = (n: number) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 });
export const drcr = (n: number) => (Number(n) === 0 ? "0" : Number(n) > 0 ? `${money(n)} Dr` : `${money(n)} Cr`);
