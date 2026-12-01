"use client";
import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";

function Label({ code, label, price }: { code: string; label: string; price: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const ean = /^\d{13}$/.test(code);
    try { JsBarcode(ref.current, code, { format: ean ? "EAN13" : "CODE128", height: 36, width: 1.4, fontSize: 11, margin: 2 }); }
    catch { JsBarcode(ref.current, code, { format: "CODE128", height: 36, width: 1.4, fontSize: 11, margin: 2 }); }
  }, [code]);
  return (
    <div className="flex h-[30mm] flex-col items-center justify-center overflow-hidden border border-dashed border-gray-300 p-1 text-center" style={{ breakInside: "avoid" }}>
      <p className="w-full truncate text-[10px] font-semibold">{label}</p>
      <svg ref={ref} className="max-w-full" />
      <p className="text-[10px] font-bold">{price}</p>
    </div>
  );
}

export function BarcodeLabels({ items, copies }: { items: { code: string; label: string; price: string }[]; copies: number }) {
  return <div className="grid grid-cols-3 gap-1">{items.flatMap((it, i) => Array.from({ length: copies }, (_, k) => <Label key={`${i}-${k}`} {...it} />))}</div>;
}
