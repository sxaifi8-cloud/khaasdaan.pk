// FILE: app/print/online/[orderId]/page.tsx
// Online / takeaway / walk-in bill. One print job produces TWO slips with the same receipt number and total:
//   1) CUSTOMER COPY
//   2) KITCHEN / ACCOUNTS COPY (kept by the restaurant for audit)
// Every print after the first is marked "REPRINT #n" on both slips.
// Replace your existing app/print/online/[orderId]/page.tsx with this file.

'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useParams } from 'next/navigation';
import { Printer } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { ReceiptHeader, ReceiptFooter } from '@/components/print/ReceiptBrand';

interface PrintableOnlineOrder {
  id: string;
  receipt_number: string;
  channel: string;
  order_type: 'delivery' | 'takeaway' | string;
  external_order_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  delivery_area: string | null;
  delivery_address: string | null;
  notes: string | null;
  subtotal: number;
  discount_amount: number;
  delivery_fee: number;
  tax_amount: number;
  total_amount: number;
  payment_status: string;
  payment_method: string | null;
  created_at: string;
  bill_print_count?: number | null;
  order_items: {
    id: string;
    item_name: string;
    variant_name: string | null;
    quantity: number;
    unit_price: number;
    line_total: number;
    item_notes: string | null;
  }[];
}

const ORDER_FIELDS = `
  id,
  receipt_number,
  channel,
  order_type,
  external_order_id,
  customer_name,
  customer_phone,
  delivery_area,
  delivery_address,
  notes,
  subtotal,
  discount_amount,
  delivery_fee,
  tax_amount,
  total_amount,
  payment_status,
  payment_method,
  created_at,
  order_items (
    id,
    item_name,
    variant_name,
    quantity,
    unit_price,
    line_total,
    item_notes
  )
`;

// Same query plus the print counter (needs the bill_print_count column; see the SQL in chat)
const ORDER_FIELDS_WITH_COUNT = ORDER_FIELDS.replace('created_at,', 'created_at,\n  bill_print_count,');

const rs = (n: number) => `Rs.${Math.round(Number(n || 0)).toLocaleString()}`;

const localCountKey = (id: string) => `bill_prints:${id}`;

function readLocalCount(id: string): number {
  try {
    return Number(window.localStorage.getItem(localCountKey(id)) || 0) || 0;
  } catch {
    return 0;
  }
}

function writeLocalCount(id: string, n: number) {
  try {
    window.localStorage.setItem(localCountKey(id), String(n));
  } catch {
    /* storage unavailable: ignore */
  }
}

function PrintOnlineContent() {
  const params = useParams<{ orderId: string }>();
  const orderId = params?.orderId;
  const [order, setOrder] = useState<PrintableOnlineOrder | null>(null);
  const [formattedDate, setFormattedDate] = useState<string>('');
  const [printedAt, setPrintedAt] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [printsBefore, setPrintsBefore] = useState(0);
  const [sessionPrints, setSessionPrints] = useState(0);

  useEffect(() => {
    if (!orderId) return;
    (async () => {
      // Try with the print counter first; fall back if that column does not exist yet
      const withCount = await supabase
        .from('orders')
        .select(ORDER_FIELDS_WITH_COUNT)
        .eq('id', orderId)
        .single();

      let rowData: unknown = withCount.data;
      if (withCount.error) {
        const plain = await supabase.from('orders').select(ORDER_FIELDS).eq('id', orderId).single();
        rowData = plain.data;
      }

      if (rowData) {
        const typed = rowData as PrintableOnlineOrder;
        setOrder(typed);
        setPrintsBefore(Math.max(Number(typed.bill_print_count ?? 0), readLocalCount(typed.id)));
        setFormattedDate(
          new Date(typed.created_at).toLocaleString('en-PK', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })
        );
      }
      setPrintedAt(
        new Date().toLocaleString('en-PK', {
          dateStyle: 'medium',
          timeStyle: 'short',
        })
      );
      setLoading(false);
    })();
  }, [orderId]);

  if (loading) {
    return <div className="p-6 text-xs text-slate-600">Loading receipt...</div>;
  }

  if (!order) {
    return <div className="p-6 text-xs text-rose-600">Receipt not found.</div>;
  }

  const isTakeaway = order.order_type === 'takeaway';
  const topBannerLabel = isTakeaway ? 'TAKEAWAY / COLLECTION' : 'ONLINE ORDER';
  const printNo = printsBefore + sessionPrints;
  const copyTag = printNo === 0 ? 'ORIGINAL' : `REPRINT #${printNo}`;
  const discount = Number(order.discount_amount || 0);
  const totalQty = (order.order_items || []).reduce((s, i) => s + Number(i.quantity || 0), 0);

  const handlePrint = async () => {
    const next = printNo + 1;
    writeLocalCount(order.id, next);

    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
    if (isOnline) {
      // Silently ignored if the bill_print_count column is not added yet
      await supabase.from('orders').update({ bill_print_count: next }).eq('id', order.id);
    }

    window.print();
    setSessionPrints((n) => n + 1);
  };

  const renderSlip = (copy: 'customer' | 'accounts') => {
    const isAccounts = copy === 'accounts';

    return (
      <div
        className={`mx-auto w-[80mm] bg-white p-3 font-mono text-[11px] leading-snug text-black shadow print:shadow-none ${
          isAccounts ? '' : 'print:break-after-page'
        }`}
      >
        <div className="mb-1.5 flex items-center justify-between border-b border-black pb-1 text-[10px] font-extrabold uppercase">
          <span>{isAccounts ? 'Kitchen / Accounts copy' : 'Customer copy'}</span>
          <span>{copyTag}</span>
        </div>

        {printNo > 0 && (
          <div className="mb-1.5 border-2 border-black py-0.5 text-center text-xs font-black tracking-widest">
            *** REPRINT ***
          </div>
        )}

        <div className="mb-2 border-2 border-black bg-black py-1 text-center text-xs font-extrabold tracking-wider text-white print:bg-white print:text-black">
          *** {topBannerLabel} ***
        </div>

        <ReceiptHeader receiptNumber={order.receipt_number} dateText={formattedDate} />

        <div className="space-y-0.5 border-b border-dashed border-black py-2">
          <div>
            <strong>Source:</strong> {order.channel.replace('_', ' ').toUpperCase()}
          </div>
          <div>
            <strong>Mode:</strong> {isTakeaway ? 'Takeaway / Collection' : 'Home Delivery'}
          </div>
          {order.external_order_id && (
            <div>
              <strong>Platform Ref:</strong> {order.external_order_id}
            </div>
          )}
          {order.customer_name && (
            <div>
              <strong>Customer:</strong> {order.customer_name}
            </div>
          )}
          {order.customer_phone && (
            <div>
              <strong>Phone:</strong> {order.customer_phone}
            </div>
          )}
          {!isTakeaway && order.delivery_area && (
            <div>
              <strong>Area:</strong> {order.delivery_area}
            </div>
          )}
          {!isTakeaway && order.delivery_address && (
            <div>
              <strong>Address:</strong> {order.delivery_address}
            </div>
          )}
          {order.notes && (
            <div>
              <strong>Note:</strong> {order.notes}
            </div>
          )}
        </div>

        <div className="space-y-1.5 border-b border-dashed border-black py-2">
          <div className="flex justify-between border-b border-black pb-1 text-[10px] font-bold">
            <span>ITEM</span>
            <span>AMOUNT</span>
          </div>

          {order.order_items?.map((item) => (
            <div key={item.id}>
              <div className="flex justify-between gap-2">
                <span className="font-bold">
                  {item.quantity}x {item.item_name}
                  {item.variant_name ? ` (${item.variant_name})` : ''}
                </span>
                <span className="shrink-0 font-bold">{rs(item.line_total)}</span>
              </div>
              {item.item_notes && <div className="pl-3 text-[10px]">* {item.item_notes}</div>}
            </div>
          ))}
        </div>

        <div className="space-y-1 pt-2">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{rs(order.subtotal)}</span>
          </div>

          {!isTakeaway && Number(order.delivery_fee) > 0 && (
            <div className="flex justify-between">
              <span>Delivery Fee</span>
              <span>{rs(order.delivery_fee)}</span>
            </div>
          )}

          {discount > 0 && (
            <div className="flex justify-between">
              <span>Discount</span>
              <span>-{rs(discount)}</span>
            </div>
          )}

          {Number(order.tax_amount) > 0 && (
            <div className="flex justify-between">
              <span>Tax</span>
              <span>{rs(order.tax_amount)}</span>
            </div>
          )}

          <div className="flex justify-between border-t-2 border-black pt-1 text-xs font-extrabold">
            <span>TOTAL</span>
            <span>{rs(order.total_amount)}</span>
          </div>

          <div className="pt-1 text-[10px]">
            Payment: <strong>{order.payment_status.toUpperCase()}</strong>
            {order.payment_method ? ` (${order.payment_method.replace('_', ' ')})` : ''}
          </div>
        </div>

        {/* A discount must be visible on both copies so it cannot be added quietly */}
        {discount > 0 && (
          <div className="mt-2 border-2 border-black px-1.5 py-1 text-center text-[10px] font-black">
            DISCOUNT GIVEN: {rs(discount)}
          </div>
        )}

        {isAccounts ? (
          <div className="mt-3 space-y-2 border-t border-dashed border-black pt-2 text-[10px] font-bold">
            <div>
              {totalQty} item(s) &bull; Total {rs(order.total_amount)} &bull; {order.receipt_number}
            </div>
            <div>Cashier: ______________________</div>
            {discount > 0 && <div>Discount approved by: ____________</div>}
            <div>Kitchen checked: ______________</div>
            {!isTakeaway && <div>Rider / handed to: ____________</div>}
            <div className="text-center">Match with customer copy &bull; Printed {printedAt}</div>
          </div>
        ) : (
          <div className="mt-3 space-y-0.5 border-t border-dashed border-black pt-2 text-center text-[10px]">
            <ReceiptFooter message="Thank you for ordering with us!" />
            <div>Printed {printedAt}</div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-200 p-4 print:bg-white print:p-0">
      <div className="mx-auto mb-4 w-[80mm] space-y-2 print:hidden">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => window.close()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print bill (2 copies)</span>
          </button>
        </div>

        {printNo > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
            This bill was already printed {printNo} time{printNo === 1 ? '' : 's'}. The next print
            will be marked REPRINT #{printNo}.
          </div>
        )}
      </div>

      {renderSlip('customer')}

      <div className="mx-auto my-3 w-[80mm] text-center text-[10px] font-bold text-slate-500 print:hidden">
        - - - - - - - - cut here - - - - - - - -
      </div>

      {renderSlip('accounts')}
    </div>
  );
}

export default function PrintOnlineReceiptPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-600">Loading receipt...</div>}>
      <PrintOnlineContent />
    </Suspense>
  );
}