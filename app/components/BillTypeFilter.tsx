"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { BILL_SCOPES, TAX_SCOPES, hasNestedTax, type BillFilter, type BillScope } from "@/lib/analytics";

/**
 * All Bills / Retail / Wholesale of the Analytics page. Retail and Wholesale open their
 * All / GST / Non-GST choices as a dropdown directly below the button.
 */
export default function BillTypeFilter({ value, onChange }: { value: BillFilter; onChange: (next: BillFilter) => void }) {
  const [openScope, setOpenScope] = useState<BillScope | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openScope) return;
    const closeOutside = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpenScope(null);
    };
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenScope(null);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [openScope]);

  const pickScope = (scope: BillScope) => {
    // Pressing the selected button again only opens or closes its list; the GST choice stays.
    if (scope !== value.scope) onChange({ scope, tax: "all" });
    setOpenScope(hasNestedTax(scope) && openScope !== scope ? scope : null);
  };

  return (
    <div ref={box} className="flex items-center gap-0.5 rounded-2xl border border-black/10 bg-white p-1.5 shadow-xs" role="group" aria-label="Bill type">
      {BILL_SCOPES.map(([scope, label]) => {
        const nested = hasNestedTax(scope);
        const open = openScope === scope;
        return (
          <div key={scope} className="relative max-sm:flex-1">
            <button
              type="button"
              aria-pressed={value.scope === scope}
              aria-expanded={nested ? open : undefined}
              onClick={() => pickScope(scope)}
              className={`inline-flex w-full items-center justify-center gap-1 px-3 py-1.5 max-sm:px-2 max-sm:py-2 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer ${
                value.scope === scope ? "bg-[#0D47A1] text-white shadow-sm" : "text-black hover:bg-black/5"
              }`}
            >
              {label}
              {nested && <ChevronDown className={`h-3 w-3 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />}
            </button>
            {open && (
              <div
                role="group"
                aria-label={`${label} GST filter`}
                className={`absolute ${scope === "wholesale" ? "right-0" : "left-0"} top-full z-50 mt-2.5 flex w-[168px] flex-col gap-0.5 rounded-2xl border border-black/10 bg-white p-1.5 shadow-xl`}
              >
                {TAX_SCOPES.map(([tax, taxLabel]) => (
                  <button
                    key={tax}
                    type="button"
                    aria-pressed={value.tax === tax}
                    onClick={() => {
                      onChange({ scope, tax });
                      setOpenScope(null);
                    }}
                    className={`w-full px-3 py-2 max-sm:py-2.5 rounded-xl text-left text-[10px] font-black uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer ${
                      value.tax === tax ? "bg-[#0D47A1] text-white shadow-sm" : "text-black hover:bg-black/5"
                    }`}
                  >
                    {taxLabel} {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
