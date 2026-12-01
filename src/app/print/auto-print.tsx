"use client";
import { useEffect } from "react";

export function AutoPrint() {
  useEffect(() => {
    const id = setTimeout(() => window.print(), 400);
    return () => clearTimeout(id);
  }, []);
  return (
    <div className="no-print fixed bottom-4 end-4 flex gap-2">
      <button onClick={() => window.print()} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white shadow">Print / PDF</button>
      <button onClick={() => window.close()} className="rounded-lg border px-4 py-2 text-sm">✕</button>
    </div>
  );
}
