import { useEffect, useRef, useState } from "react";
// @ts-ignore -- keeps the build working with or without bundled types
import JsBarcode from "jsbarcode";
import { money } from "./format";
import { notify } from "./ui";

export type LabelItem = { name: string; code: string; barcode: string | null; sale_price: number };

function Label({ item, price }: { item: LabelItem; price: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    try { JsBarcode(ref.current, item.barcode || item.code, { format: "CODE128", height: 36, width: 1.4, fontSize: 11, margin: 0 }); }
    catch { notify("This barcode contains characters that cannot be printed."); }
  }, [item]);
  return <div className="label"><b>{item.name}</b><svg ref={ref} />{price && <span>{money(item.sale_price)}</span>}</div>;
}

export default function Labels({ item, onClose }: { item: LabelItem; onClose: () => void }) {
  const [count, setCount] = useState(12);
  const [price, setPrice] = useState(true);
  return (
    <div className="modal labels" role="dialog" aria-modal="true">
      <div className="sheet">
        <div className="bar noprint">
          <label>Number of labels <input type="number" min="1" max="200" value={count} onChange={(e) => setCount(Math.min(200, Math.max(1, Number(e.target.value))))} /></label>
          <label><input type="checkbox" checked={price} onChange={(e) => setPrice(e.target.checked)} /> Show price</label>
          <button className="primary" onClick={() => window.print()}>Print Labels</button>
          <button className="chip" onClick={onClose}>Close</button>
        </div>
        <div className="label-grid">{Array.from({ length: count }, (_, i) => <Label key={i} item={item} price={price} />)}</div>
      </div>
    </div>
  );
}
