"use client";

import React from "react";
import { ChevronDown, ClipboardList } from "lucide-react";

/**
 * Billing → Customer Details: the optional fields (GSTIN, birthday, email, remarks) behind one slim row.
 * Closed, it says what is filled in, so nothing typed or loaded is out of sight; `problem` marks a field
 * that has to be corrected.
 */
export default function AdditionalDetails({
  open,
  onToggle,
  title,
  filled,
  problem,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  title: React.ReactNode;
  /** Short "GSTIN 33ABC…" notes for the fields that have a value. */
  filled: string[];
  problem?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-xl border bg-[#F7FAFF] ${problem ? "border-red-500" : "border-[#64B5F6]/50"}`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls="billing-additional-details"
        className="flex h-10 w-full items-center gap-2 rounded-xl px-3 text-left cursor-pointer"
      >
        <ClipboardList className="h-4 w-4 shrink-0 text-[#0D47A1]" />
        <span className="shrink-0 text-[10px] font-black uppercase tracking-[0.15em] text-black">{title}</span>
        <span className={`min-w-0 flex-1 truncate text-[11px] font-semibold ${problem && !open ? "text-red-600" : "text-black/70"}`}>
          {open ? "" : problem || (filled.length ? filled.join("  ·  ") : "GSTIN, Birthday, Remarks (optional)")}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-[#0D47A1] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <div id="billing-additional-details" hidden={!open} className="border-t border-[#64B5F6]/30 px-3 pb-3 pt-2.5">
        {children}
      </div>
    </div>
  );
}
