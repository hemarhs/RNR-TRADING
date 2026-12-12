"use client";

import React, { useState } from "react";
import { Copy, Check, Download, Loader2, MapPin, Phone, AtSign } from "lucide-react";
import { buildCouponPdf, couponPdfFileName, COUPON_COLORS } from "@/lib/couponPdf";

export type CouponCardData = {
  code: string;
  percentage: number;
  minOrder: number;
  expiry: string | null; // YYYY-MM-DD
  personal: boolean;
  status: "valid" | "expired" | "inactive" | "used_up";
};

type Shop = { name: string; phone: string; address: string; instagram: string };

const fmtDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const inr = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 0 });

const STATUS_TEXT: Record<Exclude<CouponCardData["status"], "valid">, string> = {
  expired: "This privilege has expired.",
  inactive: "This privilege is no longer active.",
  used_up: "This privilege has reached its usage limit.",
};

// Royal blue palette: deep navy page, royal blue ticket, soft silver accents. Kept flat and calm (no glows or shimmer).
const PAGE_BG = "bg-[radial-gradient(ellipse_at_top,#152B6B_0%,#0A1739_55%,#060D22_100%)]";
const NOTCH = "bg-[#0A1739]";
const TICKET = "bg-[linear-gradient(160deg,#1C3D94_0%,#15327F_55%,#112A6E_100%)]";

/** Loads the logo as a round, sharp JPEG (stub colour outside the circle) for the PDF. */
async function logoDataUrl(): Promise<string | null> {
  try {
    const img = new Image();
    img.src = "/icon.png";
    await img.decode();
    const size = 600;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = COUPON_COLORS.stub;
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, 0, 0, size, size);
    ctx.restore();
    return canvas.toDataURL("image/jpeg", 0.92);
  } catch {
    return null;
  }
}

async function downloadPdf(shop: Shop, c: CouponCardData, customerName: string) {
  const [{ jsPDF }, logo] = await Promise.all([import("jspdf"), logoDataUrl()]);
  buildCouponPdf(jsPDF, shop, c, customerName, logo).save(couponPdfFileName(shop, c));
}

/** Thin silver hairline with a small diamond. */
function Ornament({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2 ${className}`} aria-hidden>
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#C9D6F0]/50" />
      <span className="h-1 w-1 rotate-45 bg-[#C9D6F0]/80" />
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#C9D6F0]/50" />
    </div>
  );
}

export default function CouponView({ shop, coupon, customerName }: { shop: Shop; coupon: CouponCardData | null; customerName: string }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!coupon) {
    return (
      <main className={`flex min-h-[100dvh] w-full items-center justify-center p-6 ${PAGE_BG}`}>
        <div className={`relative max-w-xs rounded-2xl border border-[#C9D6F0]/25 px-8 py-9 text-center shadow-[0_30px_80px_-30px_rgba(0,0,0,0.7)] ${TICKET}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.png" alt={`${shop.name} logo`} className="mx-auto mb-5 h-16 w-16 rounded-full bg-white object-cover ring-1 ring-[#C9D6F0]/70 ring-offset-4 ring-offset-[#15327F]" />
          <h1 className="font-serif text-xl font-semibold text-white">Privilege not found</h1>
          <Ornament className="mx-auto my-4 w-28" />
          <p className="text-sm leading-relaxed text-[#C9D6F0]">Please check the link, or ask {shop.name} to send it again.</p>
        </div>
      </main>
    );
  }

  const valid = coupon.status === "valid";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(coupon.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const download = async () => {
    setBusy(true);
    setError("");
    try {
      await downloadPdf(shop, coupon, customerName);
    } catch {
      setError("Could not create the PDF. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const details = [
    { k: "Valid Till", v: coupon.expiry ? fmtDate(coupon.expiry) : "No expiry" },
    { k: "Minimum Bill", v: coupon.minOrder > 0 ? `₹${inr(coupon.minOrder)}` : "None" },
    { k: "Redeem At", v: "Billing counter" },
  ];

  return (
    // One screen, no scrolling: landscape card on desktop, portrait card on phones.
    <main className={`relative flex min-h-[100dvh] w-full items-center justify-center overflow-hidden p-3 sm:p-6 ${PAGE_BG}`}>
      <div
        className={`relative flex w-full max-w-[340px] flex-col overflow-hidden rounded-2xl border border-[#C9D6F0]/25 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.75)] md:max-w-[720px] md:flex-row ${TICKET}`}
      >
        {/* single fine inner frame */}
        <div className="pointer-events-none absolute inset-[7px] rounded-[0.8rem] border border-[#C9D6F0]/15" />

        {/* ── Stub ── */}
        <div className="relative flex shrink-0 flex-col items-center justify-center bg-[#0F2766]/60 px-6 pb-4 pt-5 text-center md:w-[33%] md:py-9">
          <p className="hidden text-[8.5px] font-medium uppercase tracking-[0.45em] text-[#9FB3E0] md:block">Privilege Card</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icon.png"
            alt={`${shop.name} logo`}
            className="h-[clamp(3rem,8dvh,4.5rem)] w-[clamp(3rem,8dvh,4.5rem)] md:mt-5 rounded-full bg-white object-cover ring-1 ring-[#C9D6F0]/70 ring-offset-[5px] ring-offset-[#132D73] md:h-20 md:w-20"
          />
          <h1 className="mt-3 font-serif text-lg font-semibold leading-snug md:mt-5 tracking-wide text-white md:text-xl">{shop.name}</h1>
          <Ornament className="mt-2 w-28 md:mt-3" />
          <p className="mt-2 font-serif text-[13px] italic md:mt-3 text-[#C9D6F0]">
            {customerName ? (
              <>
                Reserved for <span className="not-italic font-semibold text-white">{customerName}</span>
              </>
            ) : (
              "With our compliments"
            )}
          </p>
        </div>

        {/* ── Perforation: horizontal on phones, vertical on desktop ── */}
        <div className="relative h-5 shrink-0 md:h-auto md:w-5">
          <span className={`absolute -left-2.5 top-0 z-10 h-5 w-5 rounded-full ${NOTCH} md:-top-2.5 md:left-0`} />
          <span className={`absolute -right-2.5 top-0 z-10 h-5 w-5 rounded-full ${NOTCH} md:-bottom-2.5 md:left-0 md:right-auto md:top-auto`} />
          <span className="absolute left-5 right-5 top-1/2 border-t border-dashed border-[#C9D6F0]/35 md:bottom-5 md:left-1/2 md:right-auto md:top-5 md:border-l md:border-t-0" />
        </div>

        {/* ── Offer ── */}
        <div className="relative flex min-w-0 flex-1 flex-col px-5 pb-5 pt-3 text-center md:px-8 md:py-8 md:text-left">
          <p className="text-[8.5px] font-medium uppercase tracking-[0.45em] text-[#9FB3E0]">
            {coupon.personal ? "A Personal Privilege" : "An Exclusive Privilege"}
          </p>

          <div className="mt-1 flex items-end justify-center gap-3 md:justify-start">
            <span className="font-serif text-[clamp(2.75rem,9dvh,4.25rem)] font-semibold leading-[1.05] text-white">{coupon.percentage}%</span>
            <span className="pb-2 font-serif text-lg font-medium uppercase tracking-[0.3em] text-[#C9D6F0] md:text-xl">Off</span>
          </div>
          <p className="mt-1 font-serif text-sm italic text-[#C9D6F0]">
            {coupon.minOrder > 0 ? `on your purchase of ₹${inr(coupon.minOrder)} and above` : "on your next purchase with us"}
          </p>

          {/* Code */}
          <button
            type="button"
            onClick={copy}
            className="group mt-4 flex w-full md:mt-5 items-center justify-between gap-3 rounded-lg border border-[#C9D6F0]/30 bg-[#0D225C]/70 px-4 py-2.5 text-left transition-colors hover:border-[#C9D6F0]/55"
          >
            <span className="min-w-0">
              <span className="block text-[8px] font-medium uppercase tracking-[0.35em] text-[#9FB3E0]">Privilege Code</span>
              <span className="mt-0.5 block truncate font-mono text-lg font-semibold tracking-[0.25em] text-white" data-testid="coupon-code">{coupon.code}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-[#C9D6F0]/40 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.18em] text-[#DDE6F7] transition-colors group-hover:bg-white/10">
              {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy"}
            </span>
          </button>

          {/* Details */}
          <div className="mt-3 grid grid-cols-3 divide-x divide-[#C9D6F0]/20 rounded-lg border border-[#C9D6F0]/20 py-2">
            {details.map((d) => (
              <div key={d.k} className="px-2 text-center">
                <p className="text-[7.5px] font-medium uppercase tracking-[0.25em] text-[#9FB3E0]">{d.k}</p>
                <p className="mt-0.5 text-[11.5px] font-semibold text-white">{d.v}</p>
              </div>
            ))}
          </div>

          {!valid && (
            <p className="mt-3 rounded-lg border border-[#C9D6F0]/30 bg-white/5 px-3 py-2 text-center text-xs font-semibold text-[#DDE6F7]">
              {STATUS_TEXT[coupon.status as Exclude<CouponCardData["status"], "valid">]}
            </p>
          )}

          <p className="mt-2 text-[10.5px] leading-relaxed md:mt-3 text-[#9FB3E0]">
            Present this code at the billing counter.{" "}
            {coupon.personal ? "Valid only for the mobile number it was sent to." : "Cannot be combined with other offers."}
          </p>

          <button
            type="button"
            onClick={download}
            disabled={busy || !valid}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-[#F4F7FF] md:mt-4 py-2.5 text-[10.5px] font-semibold uppercase tracking-[0.25em] text-[#15327F] transition-colors hover:bg-white disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            {busy ? "Preparing…" : "Download Privilege"}
          </button>
          {error && <p className="mt-1.5 text-center text-xs font-semibold text-[#FFD2D2]">{error}</p>}

          {/* Contact */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-0.5 border-t border-[#C9D6F0]/15 pt-2.5 md:mt-4 md:pt-3 text-[10px] text-[#C9D6F0] md:justify-start">
            {shop.address && (
              <span className="flex items-center gap-1.5"><MapPin size={11} className="shrink-0 text-[#9FB3E0]" /> {shop.address}</span>
            )}
            {shop.phone && (
              <span className="flex items-center gap-1.5"><Phone size={11} className="shrink-0 text-[#9FB3E0]" /> {shop.phone}</span>
            )}
            {shop.instagram && (
              <span className="flex items-center gap-1.5"><AtSign size={11} className="shrink-0 text-[#9FB3E0]" /> {shop.instagram}</span>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
