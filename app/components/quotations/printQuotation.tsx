"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import QuotationDocument from "./QuotationDocument";
import type { Quotation } from "@/lib/quotations";

/**
 * Prints one quotation on its own: the document is placed in #print-root and everything else on
 * the page (sidebar, buttons, other windows) is hidden while printing, the same way invoices print.
 */
export function QuotationPrinter({ quotation, onDone }: { quotation: Quotation | null; onDone: () => void }) {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  useEffect(() => { queueMicrotask(() => setRoot(document.getElementById("print-root"))); }, []);

  useEffect(() => {
    if (!quotation || !root) return;
    let cancelled = false;
    document.body.classList.add("printing-isolated");
    const cleanup = () => {
      document.body.classList.remove("printing-isolated");
      window.removeEventListener("afterprint", cleanup);
      if (!cancelled) onDone();
    };
    const run = async () => {
      try {
        if (document.fonts) await document.fonts.ready;
        const imgs = Array.from(root.querySelectorAll("img"));
        await Promise.all(imgs.map((img) => (img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; }))));
      } catch {
        /* print anyway */
      }
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          window.addEventListener("afterprint", cleanup);
          try {
            window.print();
          } catch (e) {
            console.error("Print failed:", e);
          }
          setTimeout(() => {
            if (document.body.classList.contains("printing-isolated")) cleanup();
          }, 3000);
        }),
      );
    };
    void run();
    return () => {
      cancelled = true;
      document.body.classList.remove("printing-isolated");
    };
  }, [quotation, root, onDone]);

  if (!quotation || !root) return null;
  return createPortal(<QuotationDocument quotation={quotation} />, root);
}
