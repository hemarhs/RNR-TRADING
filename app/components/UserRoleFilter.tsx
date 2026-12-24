"use client";

import React from "react";
import { ROLE_FILTERS, type RoleFilter } from "@/lib/userRole";

/**
 * "Filter by User Role", the same field in Advance Orders, Quotations, Order History, Outstanding
 * Credits (a field of the filter card) and Stock Movements (inline in the ledger toolbar).
 */
export default function UserRoleFilter({
  value,
  onChange,
  inline = false,
}: {
  value: RoleFilter;
  onChange: (v: RoleFilter) => void;
  inline?: boolean;
}) {
  const options = ROLE_FILTERS.map(([key, label]) => (
    <option key={key} value={key}>{label}</option>
  ));
  const hint = "Who created the record. Older records without a saved login appear under All only.";
  if (inline) {
    return (
      <label className="flex items-center gap-2" title={hint}>
        <span className="whitespace-nowrap text-[9px] font-black uppercase tracking-wider text-black">Filter by User Role</span>
        <select
          value={value}
          onChange={(e) => onChange(e.target.value as RoleFilter)}
          className="cursor-pointer rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-bold outline-none focus:border-[#64B5F6]"
        >
          {options}
        </select>
      </label>
    );
  }
  return (
    <label className="block" title={hint}>
      <span className="block whitespace-nowrap text-[9px] font-black uppercase tracking-wider text-black mb-1.5">Filter by User Role</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as RoleFilter)}
        className="w-full bg-white border border-black/10 rounded-xl px-3 py-2.5 text-xs font-bold focus:outline-none focus:border-[#64B5F6] cursor-pointer"
      >
        {options}
      </select>
    </label>
  );
}
