"use client";

import React from "react";
import { ZoomIn, ZoomOut } from "lucide-react";

const A4_PX = (210 * 96) / 25.4; // 210 mm on screen

/**
 * Shows the A4 page on screen as it prints, without the blank paper under a short document. Where the space is narrower than the page (phones),
 * the whole page is scaled down to fit, with a button to read it at full size and scroll.
 * `tapToZoom`: no button; tapping the page switches between the whole page and full size.
 */
export default function A4SheetPreview({ children, tapToZoom }: { children: React.ReactNode; tapToZoom?: boolean }) {
  const boxRef = React.useRef<HTMLDivElement>(null);
  const [fit, setFit] = React.useState(1);
  const [full, setFull] = React.useState(false);

  React.useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setFit(Math.min(1, w / A4_PX));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="w-full min-w-0">
      <style>{`@media print { .a4-sheet-scale { zoom: 1 !important; width: auto !important; } .a4-sheet-box { overflow: visible !important; } }`}</style>
      {fit < 0.8 && tapToZoom && (
        <p className="mb-2 text-center text-[11px] font-semibold text-black/65 print:hidden">{full ? "Tap the page to see all of it" : "Tap the page to read it larger"}</p>
      )}
      {fit < 0.8 && !tapToZoom && (
        <div className="mb-2 flex justify-end print:hidden">
          <button
            type="button"
            onClick={() => setFull((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-black/15 bg-white px-3 text-[11px] font-black uppercase tracking-wider text-black hover:bg-black/5 cursor-pointer"
          >
            {full ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />} {full ? "Fit page" : "Full size"}
          </button>
        </div>
      )}
      <div ref={boxRef} onClick={tapToZoom && fit < 0.8 ? () => setFull((v) => !v) : undefined} className={`a4-sheet-box w-full ${full ? "overflow-x-auto" : "overflow-hidden"}`}>
        <div className="a4-sheet-scale mx-auto w-[210mm]" style={{ zoom: full ? 1 : fit }}>
          {children}
        </div>
      </div>
    </div>
  );
}
