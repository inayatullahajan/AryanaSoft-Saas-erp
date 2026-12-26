import { ReceiptText, SquarePen, HandCoins, RotateCcw, CircleArrowDown, CircleArrowUp, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { CalendarClock, Bell, ChevronDown, LogOut, Settings, Users, Truck, Package, MapPin } from "lucide-react";
import { supabase } from "./supabase";
import Parties, { AreaList } from "./Parties";
import Bill from "./Bill";
import Returns from "./Returns";
import Warehouses from "./Warehouses";
import Ledger, { type PartyRef } from "./Ledger";
import Settings_ from "./Settings";
import { setDateFormat } from "./format";
import { consoles, globalItems, type ConsoleName, type Item } from "./modules";

// Dashboard links for each console: [label, icon, page it opens]
const quickLinks: Record<ConsoleName, [string, LucideIcon, string][]> = {
  Customer: [["Sale Bill", ReceiptText, "Sale Bill"], ["Quotation", SquarePen, "Quotation"], ["Customer Payment", HandCoins, "Customer Payment"], ["Sale Return", RotateCcw, "Sale Return"], ["Debit List", CircleArrowDown, "Debit List"]],
  Supplier: [["Purchase Bill", ReceiptText, "Purchase Bill"], ["Purchase Order", SquarePen, "Purchase Order"], ["Supplier Payment", HandCoins, "Supplier Payment"], ["Credit List", CircleArrowUp, "Credit List"], ["Purchase Return", RotateCcw, "Purchase Return"], ["Total Suppliers", Users, "Suppliers"]],
};

const mouse = (fn: () => void) => (e: React.PointerEvent) => { if (e.pointerType === "mouse") fn(); };

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const iso = now.toISOString();
  return <div>{iso.slice(0, 10)}<br />{iso.slice(11, 19)} UTC</div>;
}

export default function Shell({ company, companyId }: { company: string; companyId: string }) {
  const [con, setCon] = useState<ConsoleName>("Customer");
  const [page, setPage] = useState("Dashboard");
  const [side, setSide] = useState(false);
  const [menu, setMenu] = useState(false);
  const [low, setLow] = useState(0);
  const [expiring, setExpiring] = useState(0);
  const [stockTab, setStockTab] = useState("Items");
  useEffect(() => {
    void supabase.rpc("lot_stock", { p_company: companyId, p_product: null, p_date: new Date().toISOString().slice(0, 10) })
      .then(({ data }) => setExpiring((data as { days_left: number | null }[] | null)?.filter((l) => l.days_left !== null && l.days_left <= 30).length ?? 0));
  }, [companyId, page]);
  const [stockFilter, setStockFilter] = useState("all");
  useEffect(() => {
    const check = () => supabase.rpc("list_products", { p_company: companyId, p_status: "low", p_limit: 1 })
      .then(({ data, error }) => { if (!error) setLow((data as { total: number }[])[0]?.total ?? 0); });
    void check();
    const t = setInterval(check, 60000);
    return () => clearInterval(t);
  }, [companyId, page]);
  const [soa, setSoa] = useState<PartyRef | null>(null);
  useEffect(() => {
    void supabase.from("companies").select("date_format").eq("id", companyId).single().then(({ data }) => { if (data) setDateFormat(data.date_format); });
  }, [companyId]);
  const close = () => { setSide(false); setMenu(false); };

  const button = ([name, Icon]: Item, after: () => void) => (
    <button key={name} title={name} className={name === page ? "on" : ""} onClick={() => { setStockFilter("all"); setStockTab("Items"); setSoa(null); setPage(name); after(); }}>
      <Icon size={18} /><span>{name}</span>
    </button>
  );

  return (
    <>
      <nav className={side ? "side open" : "side"} onPointerEnter={mouse(() => setSide(true))} onPointerLeave={mouse(() => setSide(false))}>
        <div className="logo"><b>{company.charAt(0).toUpperCase()}</b><span>{company}</span></div>
        {consoles[con].map((i) => button(i, () => { setSide(true); setMenu(false); }))}
        <div className="bottom">{button(["Settings", Settings], () => setSide(true))}</div>
      </nav>
      {(side || menu) && <div className="backdrop" onClick={close} />}
      <div className="wrap">
        <header>
          <Clock />
          <strong>{con} Console</strong>
          <div className="right" onPointerLeave={mouse(() => setMenu(false))}>
            <button className="bell" aria-label={`${expiring} expired or expiring lots`} title={`${expiring} expired or expiring lots`} onClick={() => { setStockTab("Lots & Expiry"); setCon("Customer"); setPage("Inventory"); close(); }}>
              <CalendarClock size={18} />{expiring > 0 && <span className="badge">{expiring}</span>}
            </button>
            <button className="bell" aria-label={`Notifications: ${low} low stock products`} title={`${low} low stock products`} onClick={() => { setStockTab("Items"); setStockFilter("low"); setCon("Customer"); setPage("Inventory"); close(); }}>
              <Bell size={18} />{low > 0 && <span className="badge">{low}</span>}
            </button>
            <button aria-label="Global menu" aria-expanded={menu} onPointerEnter={mouse(() => setMenu(true))} onClick={(e) => { setSide(false); setMenu((e.nativeEvent as PointerEvent).pointerType === "mouse" || !menu); }}>
              <ChevronDown size={18} />
            </button>
            <div className={menu ? "menu open" : "menu"}>
              {(["Customer", "Supplier"] as const).map((c) => (
                <button key={c} className={c === con ? "on" : ""} onClick={() => { setCon(c); setPage("Dashboard"); close(); }}>{c} Console</button>
              ))}
              <hr />
              {globalItems.map((i) => button(i, close))}
              <hr />
              <button onClick={() => supabase.auth.signOut()}><LogOut size={18} />Sign out</button>
            </div>
          </div>
        </header>
        <div className="crumb">Home › {con} Console › <b>{page}</b></div>
        {page === "Dashboard" && (
          <div className="qlinks">
            {quickLinks[con].map(([label, Icon, target]) => (
              <button key={label} onClick={() => { setStockFilter("all"); setStockTab("Items"); setSoa(null); setPage(target); }}><Icon size={20} />{label}</button>
            ))}
          </div>
        )}
        <main>
          {page === "Dashboard" ? (
            <>
              <h1>Dashboard</h1>
              <div className="grid">
                {[con === "Customer" ? "Sales" : "Purchases", con === "Customer" ? "Receivable" : "Payable", "Expenses", "Cash in hand", "Bank"].map((t) => (
                  <div className="card" key={t}>{t}<strong className="big">—</strong></div>
                ))}
              </div>
              <p>Live figures will appear here when the reports are connected.</p>
            </>
          ) : page === "Customers" || page === "Suppliers" ? (
            <Parties key={page} companyId={companyId} role={page === "Customers" ? "customer" : "supplier"} onOpenLedger={(p) => { setSoa(p); setPage("SOA"); }} />
          ) : page === "Inventory" ? (
            <Warehouses key={stockTab + stockFilter} companyId={companyId} initialTab={stockTab} stockFilter={stockFilter} />
          ) : page === "Purchase Bill" ? (
            <Bill key="purchase" companyId={companyId} kind="purchase" />
          ) : page === "Sale Bill" ? (
            <Bill key="sale" companyId={companyId} kind="sale" />
          ) : page === "SOA" ? (
            <Ledger key={soa?.id ?? "soa"} companyId={companyId} initial={soa} />
          ) : page === "Settings" ? (
            <Settings_ companyId={companyId} />
          ) : page === "Sale Return" || page === "Purchase Return" ? (
            <Returns key={page} companyId={companyId} kind={page === "Sale Return" ? "sale" : "purchase"} />
          ) : page === "Area List" ? (
            <AreaList companyId={companyId} />
          ) : (
            <div className="card"><h2>{page}</h2><p>This screen is not built yet.</p></div>
          )}
        </main>
      </div>
    </>
  );
}
