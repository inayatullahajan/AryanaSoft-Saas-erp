import { useEffect, useState } from "react";
import { Bell, ChevronDown, LogOut, Settings } from "lucide-react";
import { supabase } from "./supabase";
import Parties, { AreaList } from "./Parties";
import { consoles, globalItems, type ConsoleName, type Item } from "./modules";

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
  const close = () => { setSide(false); setMenu(false); };

  const button = ([name, Icon]: Item, after: () => void) => (
    <button key={name} title={name} className={name === page ? "on" : ""} onClick={() => { setPage(name); after(); }}>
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
            <button aria-label="Notifications"><Bell size={18} /></button>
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
        <main>
          {page === "Dashboard" ? (
            <>
              <div className="grid">
                {[con === "Customer" ? "Sales" : "Purchases", con === "Customer" ? "Receivable" : "Payable", "Expenses", "Cash in hand", "Bank"].map((t) => (
                  <div className="card" key={t}>{t}<strong className="big">—</strong></div>
                ))}
              </div>
              <p>Live figures will appear here when the reports are connected.</p>
            </>
          ) : page === "Customers" || page === "Suppliers" ? (
            <Parties key={page} companyId={companyId} role={page === "Customers" ? "customer" : "supplier"} />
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
