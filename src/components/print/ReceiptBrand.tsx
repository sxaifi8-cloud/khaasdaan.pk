// FILE: components/print/ReceiptBrand.tsx
// Shared receipt header (logo, name, address, receipt number) and footer.
// Used by the dine-in and online bill pages. Details come from lib/restaurant.ts.

'use client';

import React, { useState } from 'react';
import { RESTAURANT } from '@/lib/restaurant';

export function ReceiptHeader({
  receiptNumber,
  dateText,
}: {
  receiptNumber: string;
  dateText?: string;
}) {
  const [logoFailed, setLogoFailed] = useState(false);
  const showLogo = Boolean(RESTAURANT.logoSrc) && !logoFailed;

  return (
    <div className="border-b border-dashed border-black pb-2 text-center">
      {showLogo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={RESTAURANT.logoSrc as string}
          alt={`${RESTAURANT.name} logo`}
          onError={() => setLogoFailed(true)}
          className="mx-auto mb-1.5 block h-auto max-h-[22mm] w-auto max-w-[56mm] object-contain grayscale contrast-150 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]"
        />
      )}

      <div className="border-y-2 border-black py-1 text-xl font-black tracking-[0.2em]">
        {RESTAURANT.name}
      </div>

      {RESTAURANT.tagline && (
        <div className="mt-1 text-[10px] font-bold">{RESTAURANT.tagline}</div>
      )}

      <div className="mt-1.5 space-y-0.5 text-[10px] leading-tight">
        {RESTAURANT.address && <div>{RESTAURANT.address}</div>}
        {RESTAURANT.phone && <div>Tel: {RESTAURANT.phone}</div>}
        {RESTAURANT.website && <div>{RESTAURANT.website}</div>}
        {RESTAURANT.hours && <div>{RESTAURANT.hours}</div>}
        {RESTAURANT.ntn && <div className="font-bold">NTN: {RESTAURANT.ntn}</div>}
      </div>

      <div className="mt-2 border-t border-dashed border-black pt-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider">Receipt no.</div>
        <div className="text-base font-black tracking-wide">{receiptNumber}</div>
        {dateText && <div className="text-[10px]">{dateText}</div>}
      </div>
    </div>
  );
}

export function ReceiptFooter({ message }: { message?: string }) {
  return (
    <div className="space-y-0.5 text-center text-[10px]">
      <div className="text-xs font-extrabold">{message || RESTAURANT.thankYou}</div>
      {RESTAURANT.website && <div>Order online: {RESTAURANT.website}</div>}
      {RESTAURANT.phone && <div>Call: {RESTAURANT.phone}</div>}
      {RESTAURANT.feedbackLine && <div>{RESTAURANT.feedbackLine}</div>}
    </div>
  );
}