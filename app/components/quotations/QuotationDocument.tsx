"use client";

import React from "react";
import A4SheetPreview from "@/app/components/A4SheetPreview";
import PrintableReceipt from "@/app/components/PrintableReceipt";
import { normalizeOrder } from "@/lib/normalizeOrder";
import { quotationAsPrintOrder, quotationPrintDoc, type Quotation } from "@/lib/quotations";

/**
 * A quotation on screen: after it is created in Billing, from the eye icon, and on the shared link.
 * It is the same template, fed the same way, as Print -> A4 (PrintSettingsModal), so there is only one design.
 */
export default function QuotationDocument({ quotation, tapToZoom }: { quotation: Quotation; tapToZoom?: boolean }) {
  const order = normalizeOrder(quotationAsPrintOrder(quotation));
  if (!order) return null;
  const doc = quotationPrintDoc(quotation);
  return (
    <A4SheetPreview tapToZoom={tapToZoom}>
      <PrintableReceipt order={order} paper="a4" size="a4" docTitle={doc.title} docMeta={doc.meta} hidePayment={doc.hidePayment} notes={doc.notes} sheet />
    </A4SheetPreview>
  );
}
